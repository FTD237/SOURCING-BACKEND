import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import Company from '../company/company.entity';
import { JourSemaine } from '../common/enum/jour-semaine.enum';

/**
 * Plage horaire hebdomadaire pendant laquelle une entreprise accepte des
 * entretiens (ex. lundi 08:00–12:00). Plusieurs plages par jour sont possibles
 * (matin / après-midi). Un jour sans plage = entreprise indisponible ce jour-là.
 */
@Entity('company_disponibilite')
@Index('IDX_COMPANY_DISPO_COMPANY_JOUR', ['companyId', 'jour'])
export class CompanyDisponibilite {
  @ApiProperty({ example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023' })
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_COMPANY_DISPONIBILITE',
  })
  id: string;

  @ApiProperty({ example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023' })
  @Column('uuid')
  companyId: string;

  @ManyToOne(() => Company, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'companyId',
    foreignKeyConstraintName: 'FK_COMPANY_DISPO_COMPANY',
  })
  company: Company;

  @ApiProperty({
    enum: JourSemaine,
    description: '1 = lundi … 7 = dimanche',
    example: JourSemaine.LUNDI,
  })
  @Column({ type: 'smallint' })
  jour: JourSemaine;

  @ApiProperty({ example: '08:00', description: 'Heure de début (HH:mm)' })
  @Column({ type: 'varchar', length: 5 })
  heureDebut: string;

  @ApiProperty({ example: '12:00', description: 'Heure de fin (HH:mm)' })
  @Column({ type: 'varchar', length: 5 })
  heureFin: string;
}
