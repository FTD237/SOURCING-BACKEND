import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import { Roles } from '../decorators/roles.decorator';
import { Roles as RolesEnum } from '../common/enum/roles.enum';
import { GetUser } from '../auth/get-user.decorator';
import { ApiCrudErrorResponses } from '../decorators/api-common-response.decorator';
import { RendezVousService } from './rendez-vous.service';
import type { CurrentUser } from './rendez-vous.service';
import { RendezVous } from './rendez-vous.entity';
import { CompanyDisponibilite } from './disponibilite.entity';
import {
  AnnulerRendezVousDto,
  CreateRendezVousDto,
  CreneauDto,
  CreneauxQueryDto,
  FiltreRendezVousDto,
  ReprogrammerRendezVousDto,
  SetDisponibilitesDto,
} from './dto/rendez-vous.dto';

const TOUS_LES_ROLES = [
  RolesEnum.ETUDIANT,
  RolesEnum.RH,
  RolesEnum.MANAGER,
  RolesEnum.ADMIN,
  RolesEnum.SUPERADMIN,
];
const GESTIONNAIRES = [
  RolesEnum.RH,
  RolesEnum.MANAGER,
  RolesEnum.ADMIN,
  RolesEnum.SUPERADMIN,
];

@ApiTags('Rendez-vous')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('rendez-vous')
export class RendezVousController {
  constructor(private readonly rdvService: RendezVousService) {}

  /* ----------------------------- Disponibilités ----------------------------- */

  @Get('disponibilites/me')
  @Roles(RolesEnum.RH)
  @ApiOperation({ summary: "Planning hebdomadaire de l'entreprise connectée" })
  @ApiOkResponse({ type: [CompanyDisponibilite] })
  @ApiCrudErrorResponses()
  getMesDisponibilites(@GetUser() user: CurrentUser) {
    return this.rdvService.getMesDisponibilites(user);
  }

  @Put('disponibilites/me')
  @Roles(RolesEnum.RH)
  @ApiOperation({
    summary: "Définit le planning hebdomadaire de l'entreprise connectée",
    description:
      'Remplace toutes les plages existantes. Plusieurs plages par jour possibles (ex. 08:00–12:00 et 14:00–17:00), sans chevauchement. Heures locales (fuseau RDV_TIMEZONE, défaut Africa/Douala).',
  })
  @ApiOkResponse({ type: [CompanyDisponibilite] })
  @ApiCrudErrorResponses({
    badRequest: 'Plages invalides ou qui se chevauchent',
  })
  setMesDisponibilites(
    @GetUser() user: CurrentUser,
    @Body() dto: SetDisponibilitesDto,
  ) {
    return this.rdvService.setDisponibilites(user, dto);
  }

  @Get('disponibilites/company/:companyId')
  @Roles(...TOUS_LES_ROLES)
  @ApiOperation({ summary: "Planning hebdomadaire d'une entreprise" })
  @ApiParam({ name: 'companyId' })
  @ApiOkResponse({ type: [CompanyDisponibilite] })
  getDisponibilites(@Param('companyId', ParseUUIDPipe) companyId: string) {
    return this.rdvService.getDisponibilites(companyId);
  }

  @Get('creneaux')
  @Roles(...TOUS_LES_ROLES)
  @ApiOperation({
    summary: "Créneaux libres d'une entreprise pour un jour donné",
    description:
      'Découpe les plages de disponibilité du jour en créneaux de `duree` minutes et retire ceux déjà réservés ou passés.',
  })
  @ApiOkResponse({ type: [CreneauDto] })
  getCreneaux(@Query() query: CreneauxQueryDto) {
    return this.rdvService.getCreneauxLibres(query);
  }

  /* ------------------------------ Rendez-vous ------------------------------- */

  @Post()
  @Roles(...GESTIONNAIRES)
  @ApiOperation({
    summary: 'Planifie un entretien pour une candidature',
    description:
      "Vérifie que le jour ET l'heure tombent dans les disponibilités de l'entreprise, puis qu'aucun autre entretien de l'entreprise ou du candidat ne chevauche le créneau.",
  })
  @ApiCreatedResponse({ type: RendezVous })
  @ApiBadRequestResponse({
    description: 'Date passée, jour non travaillé ou heure hors disponibilités',
  })
  @ApiConflictResponse({ description: 'Chevauchement avec un autre entretien' })
  @ApiNotFoundResponse({ description: 'Candidature introuvable' })
  create(@Body() dto: CreateRendezVousDto, @GetUser() user: CurrentUser) {
    return this.rdvService.create(dto, user);
  }

  @Get()
  @Roles(...TOUS_LES_ROLES)
  @ApiOperation({
    summary: 'Liste les rendez-vous visibles par l’utilisateur',
    description:
      'RH : ceux de son entreprise ; étudiant : les siens ; manager/admin : tous.',
  })
  @ApiOkResponse({ type: [RendezVous] })
  findAll(@GetUser() user: CurrentUser, @Query() filtre: FiltreRendezVousDto) {
    return this.rdvService.findAll(user, filtre);
  }

  @Get(':id')
  @Roles(...TOUS_LES_ROLES)
  @ApiParam({ name: 'id' })
  @ApiOkResponse({ type: RendezVous })
  @ApiNotFoundResponse({ description: 'Rendez-vous introuvable' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: CurrentUser,
  ) {
    return this.rdvService.findOne(id, user);
  }

  @Patch(':id/reprogrammer')
  @Roles(...GESTIONNAIRES)
  @ApiOperation({
    summary: 'Déplace un entretien (mêmes vérifications que la création)',
  })
  @ApiParam({ name: 'id' })
  @ApiOkResponse({ type: RendezVous })
  @ApiConflictResponse({ description: 'Chevauchement avec un autre entretien' })
  reprogrammer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReprogrammerRendezVousDto,
    @GetUser() user: CurrentUser,
  ) {
    return this.rdvService.reprogrammer(id, dto, user);
  }

  @Patch(':id/confirmer')
  @Roles(RolesEnum.ETUDIANT)
  @ApiOperation({ summary: "Le candidat confirme sa présence à l'entretien" })
  @ApiParam({ name: 'id' })
  @ApiOkResponse({ type: RendezVous })
  confirmer(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: CurrentUser,
  ) {
    return this.rdvService.confirmer(id, user);
  }

  @Patch(':id/annuler')
  @Roles(...TOUS_LES_ROLES)
  @ApiOperation({
    summary:
      'Annule un entretien (entreprise ou candidat) et libère le créneau',
  })
  @ApiParam({ name: 'id' })
  @ApiOkResponse({ type: RendezVous })
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerRendezVousDto,
    @GetUser() user: CurrentUser,
  ) {
    return this.rdvService.annuler(id, dto, user);
  }
}
