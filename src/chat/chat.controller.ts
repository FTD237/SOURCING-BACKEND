import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { GetUser } from '../auth/get-user.decorator';
import { PaginationDto } from '../common/pagination';
import { ApiReponsePaginee } from '../common/swagger';
import { ChatService } from './chat.service';
import { ChatGateway } from './chat.gateway';
import { Message } from './message.entity';
import { SendDirectMessageDto } from './dto/send-direct-message.dto';
import {
  ConversationSummaryDto,
  UnreadCountDto,
} from './dto/message-response.dto';

@ApiTags('chat')
@ApiBearerAuth('JWT-auth')
@ApiUnauthorizedResponse({ description: 'Authentification requise' })
@Controller('chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly chatGateway: ChatGateway,
  ) {}

  @Get('conversations')
  @ApiOperation({
    summary: "Liste les conversations de l'utilisateur connecté",
    description:
      'Une entrée par interlocuteur, avec le dernier message et le nombre de messages non lus.',
  })
  @ApiOkResponse({ type: ConversationSummaryDto, isArray: true })
  getConversations(@GetUser('id') userId: string) {
    return this.chatService.getConversations(userId);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Nombre total de messages non lus' })
  @ApiOkResponse({ type: UnreadCountDto })
  async getUnreadCount(@GetUser('id') userId: string): Promise<UnreadCountDto> {
    return { count: await this.chatService.getUnreadCount(userId) };
  }

  @Get('conversations/:userId')
  @ApiOperation({
    summary: 'Historique des messages avec un utilisateur',
    description: 'Paginé, du plus récent au plus ancien.',
  })
  @ApiParam({ name: 'userId', description: "ID de l'interlocuteur" })
  @ApiReponsePaginee(Message, 'Messages de la conversation')
  getConversation(
    @GetUser('id') currentUserId: string,
    @Param('userId', ParseUUIDPipe) otherUserId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.chatService.getConversation(
      currentUserId,
      otherUserId,
      pagination,
    );
  }

  @Post('messages')
  @ApiOperation({
    summary: 'Envoie un message direct',
    description:
      'Alternative REST à l’événement WebSocket `message:send` ; le message est aussi diffusé en temps réel.',
  })
  @ApiCreatedResponse({ type: Message })
  @ApiNotFoundResponse({ description: 'Destinataire introuvable' })
  async sendMessage(
    @GetUser('id') senderId: string,
    @Body() dto: SendDirectMessageDto,
  ): Promise<Message> {
    const message = await this.chatService.sendMessage(
      senderId,
      dto.recipientId,
      dto.content,
    );
    this.chatGateway.emitNewMessage(message);
    return message;
  }

  @Patch('conversations/:userId/read')
  @ApiOperation({
    summary: "Marque comme lus tous les messages reçus d'un utilisateur",
  })
  @ApiParam({ name: 'userId', description: "ID de l'interlocuteur" })
  async markConversationAsRead(
    @GetUser('id') currentUserId: string,
    @Param('userId', ParseUUIDPipe) otherUserId: string,
  ) {
    const updated = await this.chatService.markConversationAsRead(
      currentUserId,
      otherUserId,
    );
    if (updated > 0) {
      this.chatGateway.emitMessagesRead(currentUserId, otherUserId);
    }
    return { updated };
  }

  @Patch('messages/:id/read')
  @ApiOperation({ summary: 'Marque un message reçu comme lu' })
  @ApiParam({ name: 'id', description: 'ID du message' })
  @ApiOkResponse({ type: Message })
  @ApiNotFoundResponse({ description: 'Message introuvable' })
  markAsRead(
    @GetUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.chatService.markAsRead(id, userId);
  }
}
