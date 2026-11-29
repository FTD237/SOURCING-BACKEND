import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMessages1795910400000 implements MigrationInterface {
  name = 'AddMessages1795910400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "messages" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "content" text NOT NULL, "isRead" boolean NOT NULL DEFAULT false, "readAt" TIMESTAMP, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "senderId" uuid NOT NULL, "recipientId" uuid NOT NULL, CONSTRAINT "PK_MESSAGES" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_MESSAGES_SENDER_RECIPIENT" ON "messages" ("senderId", "recipientId")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_MESSAGES_RECIPIENT_READ" ON "messages" ("recipientId", "isRead")`,
    );
    await queryRunner.query(
      `ALTER TABLE "messages" ADD CONSTRAINT "FK_MESSAGES_SENDER" FOREIGN KEY ("senderId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "messages" ADD CONSTRAINT "FK_MESSAGES_RECIPIENT" FOREIGN KEY ("recipientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "messages" DROP CONSTRAINT "FK_MESSAGES_RECIPIENT"`,
    );
    await queryRunner.query(
      `ALTER TABLE "messages" DROP CONSTRAINT "FK_MESSAGES_SENDER"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_MESSAGES_RECIPIENT_READ"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_MESSAGES_SENDER_RECIPIENT"`,
    );
    await queryRunner.query(`DROP TABLE "messages"`);
  }
}
