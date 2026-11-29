import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRendezVous1795910500000 implements MigrationInterface {
  name = 'AddRendezVous1795910500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Nouveaux types de notification (tables notification + notification_preference)
    for (const enumName of [
      'notification_type_enum',
      'notification_preference_type_enum',
    ]) {
      for (const value of [
        'ENTRETIEN_PLANIFIE',
        'ENTRETIEN_REPROGRAMME',
        'ENTRETIEN_ANNULE',
        'ENTRETIEN_CONFIRME',
      ]) {
        await queryRunner.query(
          `ALTER TYPE "public"."${enumName}" ADD VALUE IF NOT EXISTS '${value}'`,
        );
      }
    }

    await queryRunner.query(
      `CREATE TABLE "company_disponibilite" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "companyId" uuid NOT NULL, "jour" smallint NOT NULL, "heureDebut" character varying(5) NOT NULL, "heureFin" character varying(5) NOT NULL, CONSTRAINT "PK_COMPANY_DISPONIBILITE" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_COMPANY_DISPO_COMPANY_JOUR" ON "company_disponibilite" ("companyId", "jour")`,
    );
    await queryRunner.query(
      `ALTER TABLE "company_disponibilite" ADD CONSTRAINT "FK_COMPANY_DISPO_COMPANY" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `CREATE TYPE "public"."rendez_vous_statut_enum" AS ENUM('actif', 'inactif', 'supprime', 'EN_ATTENTE_ACTIVATION')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."rendez_vous_statut_rdv_enum" AS ENUM('PLANIFIE', 'CONFIRME', 'ANNULE', 'TERMINE')`,
    );
    await queryRunner.query(
      `CREATE TABLE "rendez_vous" ("dte_creation" TIMESTAMP NOT NULL DEFAULT now(), "dte_modif" TIMESTAMP NOT NULL DEFAULT now(), "statut" "public"."rendez_vous_statut_enum" NOT NULL DEFAULT 'actif', "dte_suppression" TIMESTAMP, "create_by" character varying, "updated_by" character varying, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "postulerId" uuid NOT NULL, "companyId" uuid NOT NULL, "etudiantId" uuid NOT NULL, "dateDebut" TIMESTAMP WITH TIME ZONE NOT NULL, "dateFin" TIMESTAMP WITH TIME ZONE NOT NULL, "dureeMinutes" integer NOT NULL, "statut_rdv" "public"."rendez_vous_statut_rdv_enum" NOT NULL DEFAULT 'PLANIFIE', "lieu" character varying, "lienVisio" character varying, "note" text, "motifAnnulation" text, CONSTRAINT "PK_RENDEZ_VOUS" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_RDV_COMPANY_PERIODE" ON "rendez_vous" ("companyId", "dateDebut", "dateFin")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_RDV_ETUDIANT_PERIODE" ON "rendez_vous" ("etudiantId", "dateDebut", "dateFin")`,
    );
    await queryRunner.query(
      `ALTER TABLE "rendez_vous" ADD CONSTRAINT "FK_RDV_POSTULER" FOREIGN KEY ("postulerId") REFERENCES "postuler"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "rendez_vous" ADD CONSTRAINT "FK_RDV_COMPANY" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "rendez_vous" ADD CONSTRAINT "FK_RDV_ETUDIANT" FOREIGN KEY ("etudiantId") REFERENCES "etudiant"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "rendez_vous" DROP CONSTRAINT "FK_RDV_ETUDIANT"`,
    );
    await queryRunner.query(
      `ALTER TABLE "rendez_vous" DROP CONSTRAINT "FK_RDV_COMPANY"`,
    );
    await queryRunner.query(
      `ALTER TABLE "rendez_vous" DROP CONSTRAINT "FK_RDV_POSTULER"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_RDV_ETUDIANT_PERIODE"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_RDV_COMPANY_PERIODE"`);
    await queryRunner.query(`DROP TABLE "rendez_vous"`);
    await queryRunner.query(`DROP TYPE "public"."rendez_vous_statut_rdv_enum"`);
    await queryRunner.query(`DROP TYPE "public"."rendez_vous_statut_enum"`);
    await queryRunner.query(
      `ALTER TABLE "company_disponibilite" DROP CONSTRAINT "FK_COMPANY_DISPO_COMPANY"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_COMPANY_DISPO_COMPANY_JOUR"`,
    );
    await queryRunner.query(`DROP TABLE "company_disponibilite"`);
    // Postgres ne permet pas de retirer une valeur d'un enum : les valeurs
    // ENTRETIEN_* restent dans notification_type_enum (sans impact).
  }
}
