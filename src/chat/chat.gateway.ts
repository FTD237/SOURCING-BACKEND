import {
  Logger,
  UseFilters,
  UsePipes,
  ValidationPipe,
  Catch,
  ArgumentsHost,
  HttpException,
} from '@nestjs/common';
import {
  BaseWsExceptionFilter,
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Server, Socket } from 'socket.io';
import { ChatService } from './chat.service';
import {
  MarkConversationReadDto,
  SendDirectMessageDto,
  TypingDto,
} from './dto/send-direct-message.dto';
import { User } from '../user/user.entity';
import { Statut } from '../common/enum/statut.enum';
import { Message } from './message.entity';

interface JwtPayload {
  id: string;
  email: string;
  role: string;
}

interface SocketData {
  user: { id: string; email: string; role: string };
}

type AuthSocket = Socket;

/** Événements émis par le serveur vers les clients. */
export const ChatEvents = {
  NEW_MESSAGE: 'message:new',
  MESSAGES_READ: 'message:read',
  TYPING: 'typing',
  STOP_TYPING: 'typing:stop',
  USER_ONLINE: 'user:online',
  USER_OFFLINE: 'user:offline',
  ERROR: 'chat:error',
} as const;

const userRoom = (userId: string) => `user:${userId}`;

/**
 * Convertit les HttpException levées par le service (NotFound, BadRequest…)
 * en erreur WebSocket lisible par le client.
 */
@Catch()
export class ChatWsExceptionFilter extends BaseWsExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost) {
    if (exception instanceof HttpException) {
      const client = host.switchToWs().getClient<Socket>();
      const response = exception.getResponse();
      client.emit(ChatEvents.ERROR, {
        status: exception.getStatus(),
        message:
          typeof response === 'string'
            ? response
            : ((response as { message?: unknown }).message ??
              exception.message),
      });
      return;
    }
    super.catch(exception, host);
  }
}

const allowedOrigins = (process.env.CORS_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

@WebSocketGateway({
  namespace: '/chat',
  cors: { origin: allowedOrigins.length > 0 ? allowedOrigins : false },
})
@UseFilters(new ChatWsExceptionFilter())
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    transform: true,
    exceptionFactory: (errors) => new WsException(errors),
  }),
)
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly chatService: ChatService,
    private readonly jwtService: JwtService,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  /**
   * Authentifie le socket à la connexion. Le token est lu dans
   * `handshake.auth.token` (recommandé) ou l'en-tête `Authorization: Bearer`.
   */
  async handleConnection(client: AuthSocket) {
    try {
      const token = this.extractToken(client);
      if (!token) throw new WsException('Token manquant');

      const payload = await this.jwtService.verifyAsync<JwtPayload>(token);
      const user = await this.userRepository.findOne({
        where: { id: payload.id },
        select: { id: true, email: true, statut: true },
      });
      if (user?.statut !== Statut.ACTIF) {
        throw new WsException('Utilisateur introuvable ou inactif');
      }

      const data: SocketData = {
        user: { id: user.id, email: user.email, role: payload.role },
      };
      client.data = data;
      await client.join(userRoom(user.id));

      // Premier socket de cet utilisateur → il passe en ligne.
      const sockets = await this.server.in(userRoom(user.id)).fetchSockets();
      if (sockets.length === 1) {
        client.broadcast.emit(ChatEvents.USER_ONLINE, { userId: user.id });
      }
      this.logger.debug(`Socket ${client.id} connecté (user ${user.id})`);
    } catch (err) {
      this.logger.warn(
        `Connexion refusée (${client.id}) : ${(err as Error).message}`,
      );
      client.emit(ChatEvents.ERROR, {
        status: 401,
        message: 'Non authentifié',
      });
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: AuthSocket) {
    const userId = (client.data as Partial<SocketData>).user?.id;
    if (!userId) return;
    const sockets = await this.server.in(userRoom(userId)).fetchSockets();
    if (sockets.length === 0) {
      this.server.emit(ChatEvents.USER_OFFLINE, { userId });
    }
  }

  @SubscribeMessage('message:send')
  async onSendMessage(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() dto: SendDirectMessageDto,
  ): Promise<Message> {
    const message = await this.chatService.sendMessage(
      this.currentUserId(client),
      dto.recipientId,
      dto.content,
    );
    this.emitNewMessage(message);
    // Valeur retournée = accusé de réception (ack) pour l'émetteur.
    return message;
  }

  @SubscribeMessage('message:read')
  async onMarkConversationRead(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() dto: MarkConversationReadDto,
  ) {
    const userId = this.currentUserId(client);
    const updated = await this.chatService.markConversationAsRead(
      userId,
      dto.otherUserId,
    );
    if (updated > 0) this.emitMessagesRead(userId, dto.otherUserId);
    return { updated };
  }

  @SubscribeMessage('typing')
  onTyping(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() dto: TypingDto,
  ) {
    this.server
      .to(userRoom(dto.recipientId))
      .emit(ChatEvents.TYPING, { userId: this.currentUserId(client) });
  }

  @SubscribeMessage('typing:stop')
  onStopTyping(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() dto: TypingDto,
  ) {
    this.server
      .to(userRoom(dto.recipientId))
      .emit(ChatEvents.STOP_TYPING, { userId: this.currentUserId(client) });
  }

  @SubscribeMessage('user:is-online')
  async onIsOnline(@MessageBody() dto: TypingDto) {
    const sockets = await this.server
      .in(userRoom(dto.recipientId))
      .fetchSockets();
    return { userId: dto.recipientId, online: sockets.length > 0 };
  }

  /** Diffuse un message aux sockets du destinataire et de l'émetteur (multi-onglets). */
  emitNewMessage(message: Message) {
    this.server
      .to([userRoom(message.recipientId), userRoom(message.senderId)])
      .emit(ChatEvents.NEW_MESSAGE, message);
  }

  /** Prévient l'émetteur que `readerId` a lu ses messages. */
  emitMessagesRead(readerId: string, otherUserId: string) {
    this.server
      .to([userRoom(otherUserId), userRoom(readerId)])
      .emit(ChatEvents.MESSAGES_READ, { readerId, otherUserId });
  }

  private currentUserId(client: Socket): string {
    const user = (client.data as Partial<SocketData>).user;
    if (!user) throw new WsException('Non authentifié');
    return user.id;
  }

  private extractToken(client: Socket): string | undefined {
    const auth = client.handshake.auth as { token?: unknown } | undefined;
    if (typeof auth?.token === 'string' && auth.token) {
      return auth.token.replace(/^Bearer\s+/i, '');
    }
    const header = client.handshake.headers.authorization;
    if (header?.startsWith('Bearer ')) return header.slice(7);
    return undefined;
  }
}
