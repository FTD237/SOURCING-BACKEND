import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { JourSemaine } from '../../common/enum/jour-semaine.enum';
import { StatutRendezVous } from '../../common/enum/statut-rendez-vous.enum';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const DUREE_MIN = 15;
export const DUREE_MAX = 240;
export const DUREE_PAR_DEFAUT = 30;

/* ---------------------------- Disponibilités ---------------------------- */

export class PlageDisponibiliteDto {
  @ApiProperty({
    enum: JourSemaine,
    description: '1 = lundi … 7 = dimanche',
    example: JourSemaine.LUNDI,
  })
  @Type(() => Number)
  @IsEnum(JourSemaine)
  jour: JourSemaine;

  @ApiProperty({ example: '08:00', description: 'HH:mm (heure locale)' })
  @Matches(HHMM, { message: 'heureDebut doit être au format HH:mm' })
  heureDebut: string;

  @ApiProperty({ example: '12:00', description: 'HH:mm (heure locale)' })
  @Matches(HHMM, { message: 'heureFin doit être au format HH:mm' })
  heureFin: string;
}

export class SetDisponibilitesDto {
  @ApiProperty({
    type: [PlageDisponibiliteDto],
    description:
      "Planning hebdomadaire complet de l'entreprise (remplace l'existant). Une liste vide = aucune disponibilité.",
  })
  @ValidateNested({ each: true })
  @Type(() => PlageDisponibiliteDto)
  @ArrayMaxSize(50)
  plages: PlageDisponibiliteDto[];
}

/* ------------------------------ Rendez-vous ----------------------------- */

export class CreateRendezVousDto {
  @ApiProperty({ description: 'Candidature concernée par l’entretien' })
  @IsUUID()
  postulerId: string;

  @ApiProperty({
    example: '2026-12-07T10:00:00+01:00',
    description: 'Début de l’entretien (ISO 8601, avec fuseau)',
  })
  @IsDateString({ strict: true })
  dateDebut: string;

  @ApiPropertyOptional({
    example: DUREE_PAR_DEFAUT,
    minimum: DUREE_MIN,
    maximum: DUREE_MAX,
    default: DUREE_PAR_DEFAUT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(DUREE_MIN)
  @Max(DUREE_MAX)
  dureeMinutes?: number;

  @ApiPropertyOptional({ example: 'Siège – salle 2' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  lieu?: string;

  @ApiPropertyOptional({ example: 'https://meet.google.com/abc-defg-hij' })
  @IsOptional()
  @IsUrl()
  @MaxLength(500)
  lienVisio?: string;

  @ApiPropertyOptional({ example: 'Prévoir votre portfolio.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class ReprogrammerRendezVousDto {
  @ApiProperty({ example: '2026-12-08T14:00:00+01:00' })
  @IsDateString({ strict: true })
  dateDebut: string;

  @ApiPropertyOptional({ minimum: DUREE_MIN, maximum: DUREE_MAX })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(DUREE_MIN)
  @Max(DUREE_MAX)
  dureeMinutes?: number;
}

export class AnnulerRendezVousDto {
  @ApiPropertyOptional({ example: 'Indisponibilité du recruteur' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  motif?: string;
}

export class FiltreRendezVousDto {
  @ApiPropertyOptional({ example: '2026-12-01T00:00:00Z' })
  @IsOptional()
  @IsDateString()
  du?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59Z' })
  @IsOptional()
  @IsDateString()
  au?: string;

  @ApiPropertyOptional({ enum: StatutRendezVous })
  @IsOptional()
  @IsEnum(StatutRendezVous)
  statut?: StatutRendezVous;
}

export class CreneauxQueryDto {
  @ApiProperty({ description: "ID de l'entreprise" })
  @IsUUID()
  companyId: string;

  @ApiProperty({
    example: '2026-12-07',
    description: 'Jour (YYYY-MM-DD, heure locale)',
  })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'date doit être au format YYYY-MM-DD',
  })
  date: string;

  @ApiPropertyOptional({
    default: DUREE_PAR_DEFAUT,
    minimum: DUREE_MIN,
    maximum: DUREE_MAX,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(DUREE_MIN)
  @Max(DUREE_MAX)
  duree?: number;
}

export class CreneauDto {
  @ApiProperty({ example: '2026-12-07T09:00:00.000Z' })
  debut: Date;

  @ApiProperty({ example: '2026-12-07T09:30:00.000Z' })
  fin: Date;

  @ApiProperty({ example: '10:00', description: 'Heure locale de début' })
  heureLocale: string;
}
