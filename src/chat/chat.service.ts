import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Message } from './message.entity';
import { User } from '../user/user.entity';
import { Statut } from '../common/enum/statut.enum';
import { ExceptionFactory } from '../common/exceptions/exception-factory';
import { PaginationDto, paginer, ResultatPagine } from '../common/pagination';
import { ConversationSummaryDto } from './dto/message-response.dto';

/** Champs publics d'un utilisateur exposés dans la messagerie. */
const USER_PUBLIC_FIELDS = {
  id: true,
  nom: true,
  prenom: true,
  email: true,
} as const;

const MESSAGE_SELECT = {
  id: true,
  content: true,
  isRead: true,
  readAt: true,
  createdAt: true,
  senderId: true,
  recipientId: true,
  sender: USER_PUBLIC_FIELDS,
  recipient: USER_PUBLIC_FIELDS,
} as const;

@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(Message)
    private readonly messageRepository: Repository<Message>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async sendMessage(
    senderId: string,
    recipientId: string,
    content: string,
  ): Promise<Message> {
    const trimmed = content?.trim();
    if (!trimmed) {
      ExceptionFactory.badRequest('Le message ne peut pas être vide');
    }
    if (senderId === recipientId) {
      ExceptionFactory.badRequest(
        'Impossible de vous envoyer un message à vous-même',
      );
    }

    const recipient = await this.userRepository.findOne({
      where: { id: recipientId, statut: Statut.ACTIF },
      select: { id: true },
    });
    if (!recipient) {
      ExceptionFactory.notFound('Destinataire', recipientId);
    }

    const saved = await this.messageRepository.save(
      this.messageRepository.create({
        senderId,
        recipientId,
        content: trimmed,
      }),
    );

    return this.findOneWithUsers(saved.id);
  }

  /** Historique paginé d'une conversation, du plus récent au plus ancien. */
  async getConversation(
    userId: string,
    otherUserId: string,
    pagination: PaginationDto,
  ): Promise<ResultatPagine<Message>> {
    const { page, limite } = pagination;
    const result = await this.messageRepository.findAndCount({
      where: [
        { senderId: userId, recipientId: otherUserId },
        { senderId: otherUserId, recipientId: userId },
      ],
      relations: { sender: true, recipient: true },
      select: MESSAGE_SELECT,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limite,
      take: limite,
    });
    return paginer(result, pagination);
  }

  /** Liste des conversations : dernier message + nombre de non lus par interlocuteur. */
  async getConversations(userId: string): Promise<ConversationSummaryDto[]> {
    const rows = await this.messageRepository.query<
      {
        other_id: string;
        nom: string;
        prenom: string;
        email: string;
        content: string;
        created_at: Date;
        sender_id: string;
        unread_count: string;
      }[]
    >(
      `
      WITH conv AS (
        SELECT m.*,
               CASE WHEN m."senderId" = $1 THEN m."recipientId" ELSE m."senderId" END AS other_id
        FROM messages m
        WHERE m."senderId" = $1 OR m."recipientId" = $1
      ),
      last_msg AS (
        SELECT DISTINCT ON (other_id) other_id, content, "createdAt", "senderId"
        FROM conv
        ORDER BY other_id, "createdAt" DESC
      ),
      unread AS (
        SELECT other_id, COUNT(*) AS unread_count
        FROM conv
        WHERE "recipientId" = $1 AND "isRead" = false
        GROUP BY other_id
      )
      SELECT l.other_id, u.nom, u.prenom, u.email,
             l.content, l."createdAt" AS created_at, l."senderId" AS sender_id,
             COALESCE(un.unread_count, 0) AS unread_count
      FROM last_msg l
      JOIN "user" u ON u.id = l.other_id
      LEFT JOIN unread un ON un.other_id = l.other_id
      ORDER BY l."createdAt" DESC
      `,
      [userId],
    );

    return rows.map((r) => ({
      user: { id: r.other_id, nom: r.nom, prenom: r.prenom, email: r.email },
      lastMessage: r.content,
      lastMessageTime: r.created_at,
      lastMessageSenderId: r.sender_id,
      unreadCount: Number(r.unread_count),
    }));
  }

  /** Marque un message comme lu — uniquement par son destinataire. */
  async markAsRead(messageId: string, userId: string): Promise<Message> {
    const message = await this.messageRepository.findOne({
      where: { id: messageId, recipientId: userId },
    });
    if (!message) {
      ExceptionFactory.notFound('Message', messageId);
    }
    if (!message.isRead) {
      message.isRead = true;
      message.readAt = new Date();
      await this.messageRepository.save(message);
    }
    return message;
  }

  /** Marque comme lus tous les messages reçus de `otherUserId`. Retourne le nombre mis à jour. */
  async markConversationAsRead(
    userId: string,
    otherUserId: string,
  ): Promise<number> {
    const result = await this.messageRepository.update(
      { senderId: otherUserId, recipientId: userId, isRead: false },
      { isRead: true, readAt: new Date() },
    );
    return result.affected ?? 0;
  }

  async getUnreadCount(userId: string): Promise<number> {
    return this.messageRepository.count({
      where: { recipientId: userId, isRead: false },
    });
  }

  private async findOneWithUsers(id: string): Promise<Message> {
    const message = await this.messageRepository.findOne({
      where: { id },
      relations: { sender: true, recipient: true },
      select: MESSAGE_SELECT,
    });
    if (!message) {
      ExceptionFactory.notFound('Message', id);
    }
    return message;
  }
}
