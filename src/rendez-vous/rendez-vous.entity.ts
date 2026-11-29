import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AuditableEntity } from '../entity/auditable.entity';
import { Postuler } from '../postuler/postuler.entity';
import Company from '../company/company.entity';
import { Etudiant } from '../etudiant/etudiant.entity';
import { StatutRendezVous } from '../common/enum/statut-rendez-vous.enum';

@Entity('rendez_vous')
@Index('IDX_RDV_COMPANY_PERIODE', ['companyId', 'dateDebut', 'dateFin'])
@Index('IDX_RDV_ETUDIANT_PERIODE', ['etudiantId', 'dateDebut', 'dateFin'])
export class RendezVous extends AuditableEntity {
  @ApiProperty({ example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023' })
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_RENDEZ_VOUS',
  })
  id: string;

  @ApiProperty({ example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023' })
  @Column('uuid')
  postulerId: string;

  @ApiProperty({ type: () => Postuler })
  @ManyToOne(() => Postuler, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'postulerId',
    foreignKeyConstraintName: 'FK_RDV_POSTULER',
  })
  postuler: Postuler;

  /** Dénormalisé depuis l'offre pour vérifier les chevauchements rapidement. */
  @ApiProperty({ example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023' })
  @Column('uuid')
  companyId: string;

  @ApiProperty({ type: () => Company })
  @ManyToOne(() => Company, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'companyId', foreignKeyConstraintName: 'FK_RDV_COMPANY' })
  company: Company;

  @ApiProperty({ example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023' })
  @Column('uuid')
  etudiantId: string;

  @ApiProperty({ type: () => Etudiant })
  @ManyToOne(() => Etudiant, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'etudiantId',
    foreignKeyConstraintName: 'FK_RDV_ETUDIANT',
  })
  etudiant: Etudiant;

  @ApiProperty({ example: '2026-12-07T09:00:00.000Z' })
  @Column({ type: 'timestamptz' })
  dateDebut: Date;

  @ApiProperty({ example: '2026-12-07T09:30:00.000Z' })
  @Column({ type: 'timestamptz' })
  dateFin: Date;

  @ApiProperty({ example: 30 })
  @Column({ type: 'int' })
  dureeMinutes: number;

  @ApiProperty({
    enum: StatutRendezVous,
    enumName: 'StatutRendezVous',
    example: StatutRendezVous.PLANIFIE,
  })
  @Column({
    type: 'enum',
    enum: StatutRendezVous,
    enumName: 'rendez_vous_statut_rdv_enum',
    default: StatutRendezVous.PLANIFIE,
  })
  statut_rdv: StatutRendezVous;

  @ApiPropertyOptional({ example: 'Siège MTN, Douala – salle 2' })
  @Column({ type: 'varchar', nullable: true })
  lieu: string | null;

  @ApiPropertyOptional({ example: 'https://meet.google.com/abc-defg-hij' })
  @Column({ type: 'varchar', nullable: true })
  lienVisio: string | null;

  @ApiPropertyOptional({ example: 'Prévoir votre portfolio.' })
  @Column({ type: 'text', nullable: true })
  note: string | null;

  @ApiPropertyOptional({ example: 'Indisponibilité du recruteur' })
  @Column({ type: 'text', nullable: true })
  motifAnnulation: string | null;
}
