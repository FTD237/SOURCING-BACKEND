import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  DataSource,
  EntityManager,
  FindOptionsWhere,
  In,
  LessThan,
  MoreThan,
  Not,
  Repository,
} from 'typeorm';
import { RendezVous } from './rendez-vous.entity';
import { CompanyDisponibilite } from './disponibilite.entity';
import { Postuler } from '../postuler/postuler.entity';
import Company from '../company/company.entity';
import { Roles } from '../common/enum/roles.enum';
import { ExceptionFactory } from '../common/exceptions/exception-factory';
import { StatutCandidature } from '../common/enum/statut-candidature.enum';
import {
  STATUTS_RDV_ACTIFS,
  StatutRendezVous,
} from '../common/enum/statut-rendez-vous.enum';
import { NotificationService } from '../notifications/notification.service';
import { NotificationType } from '../common/enum/notification-type.enum';
import {
  AnnulerRendezVousDto,
  CreateRendezVousDto,
  CreneauDto,
  CreneauxQueryDto,
  DUREE_PAR_DEFAUT,
  FiltreRendezVousDto,
  PlageDisponibiliteDto,
  ReprogrammerRendezVousDto,
  SetDisponibilitesDto,
} from './dto/rendez-vous.dto';
import {
  getRdvTimezone,
  hhmmToMinutes,
  localToUtc,
  minutesToHhmm,
  overlaps,
  toLocalParts,
} from './rendez-vous.time';

export type CurrentUser = { id: string; email: string; role: Roles };

const ROLES_GESTION_GLOBALE = [Roles.MANAGER, Roles.ADMIN, Roles.SUPERADMIN];
const STATUTS_CANDIDATURE_CLOTURES = [
  StatutCandidature.REFUSEE,
  StatutCandidature.TERMINEE,
];
const JOURS = [
  '',
  'lundi',
  'mardi',
  'mercredi',
  'jeudi',
  'vendredi',
  'samedi',
  'dimanche',
];

@Injectable()
export class RendezVousService {
  private readonly logger = new Logger(RendezVousService.name);

  constructor(
    @InjectRepository(RendezVous)
    private readonly rdvRepository: Repository<RendezVous>,
    @InjectRepository(CompanyDisponibilite)
    private readonly dispoRepository: Repository<CompanyDisponibilite>,
    @InjectRepository(Postuler)
    private readonly postulerRepository: Repository<Postuler>,
    @InjectRepository(Company)
    private readonly companyRepository: Repository<Company>,
    private readonly dataSource: DataSource,
    private readonly notificationService: NotificationService,
  ) {}

  /* ============================ Disponibilités ============================ */

  getDisponibilites(companyId: string): Promise<CompanyDisponibilite[]> {
    return this.dispoRepository.find({
      where: { companyId },
      order: { jour: 'ASC', heureDebut: 'ASC' },
    });
  }

  async getMesDisponibilites(user: CurrentUser) {
    return this.getDisponibilites(await this.getCompanyIdOfUser(user.id));
  }

  /** Remplace le planning hebdomadaire de l'entreprise du RH connecté. */
  async setDisponibilites(
    user: CurrentUser,
    dto: SetDisponibilitesDto,
  ): Promise<CompanyDisponibilite[]> {
    const companyId = await this.getCompanyIdOfUser(user.id);
    this.validerPlages(dto.plages);

    await this.dataSource.transaction(async (manager) => {
      await manager.delete(CompanyDisponibilite, { companyId });
      if (dto.plages.length > 0) {
        await manager.insert(
          CompanyDisponibilite,
          dto.plages.map((p) => ({ ...p, companyId })),
        );
      }
    });

    return this.getDisponibilites(companyId);
  }

  /** Vérifie que chaque plage est cohérente et qu'aucune ne chevauche une autre le même jour. */
  private validerPlages(plages: PlageDisponibiliteDto[]): void {
    const parJour = new Map<number, { debut: number; fin: number }[]>();
    for (const p of plages) {
      const debut = hhmmToMinutes(p.heureDebut);
      const fin = hhmmToMinutes(p.heureFin);
      if (debut >= fin) {
        ExceptionFactory.badRequest(
          `Plage invalide le ${JOURS[p.jour]} : ${p.heureDebut} doit précéder ${p.heureFin}`,
        );
      }
      const existantes = parJour.get(p.jour) ?? [];
      const conflit = existantes.find((e) =>
        overlaps(debut, fin, e.debut, e.fin),
      );
      if (conflit) {
        ExceptionFactory.badRequest(
          `Les plages du ${JOURS[p.jour]} se chevauchent (${p.heureDebut}–${p.heureFin} et ${minutesToHhmm(conflit.debut)}–${minutesToHhmm(conflit.fin)})`,
        );
      }
      existantes.push({ debut, fin });
      parJour.set(p.jour, existantes);
    }
  }

  /* =============================== Créneaux =============================== */

  /** Créneaux libres d'une entreprise pour un jour donné (heure locale). */
  async getCreneauxLibres(query: CreneauxQueryDto): Promise<CreneauDto[]> {
    const duree = query.duree ?? DUREE_PAR_DEFAUT;
    const tz = getRdvTimezone();
    const debutJour = localToUtc(query.date, 0, tz);
    const jour = toLocalParts(debutJour, tz).jour;

    const plages = await this.dispoRepository.find({
      where: { companyId: query.companyId, jour },
      order: { heureDebut: 'ASC' },
    });
    if (plages.length === 0) return [];

    const finJour = localToUtc(query.date, 24 * 60, tz);
    const occupes = await this.rdvRepository.find({
      where: {
        companyId: query.companyId,
        statut_rdv: In(STATUTS_RDV_ACTIFS),
        dateDebut: LessThan(finJour),
        dateFin: MoreThan(debutJour),
      },
      select: { id: true, dateDebut: true, dateFin: true },
    });

    const maintenant = Date.now();
    const creneaux: CreneauDto[] = [];
    for (const plage of plages) {
      const finPlage = hhmmToMinutes(plage.heureFin);
      for (
        let m = hhmmToMinutes(plage.heureDebut);
        m + duree <= finPlage;
        m += duree
      ) {
        const debut = localToUtc(query.date, m, tz);
        const fin = new Date(debut.getTime() + duree * 60_000);
        if (debut.getTime() <= maintenant) continue;
        const pris = occupes.some((r) =>
          overlaps(
            debut.getTime(),
            fin.getTime(),
            r.dateDebut.getTime(),
            r.dateFin.getTime(),
          ),
        );
        if (!pris) creneaux.push({ debut, fin, heureLocale: minutesToHhmm(m) });
      }
    }
    return creneaux;
  }

  /* ============================== Rendez-vous ============================= */

  async create(
    dto: CreateRendezVousDto,
    user: CurrentUser,
  ): Promise<RendezVous> {
    const postuler = await this.postulerRepository.findOne({
      where: { id: dto.postulerId },
      relations: { offre: true },
    });
    if (!postuler) {
      ExceptionFactory.notFound('Candidature', dto.postulerId);
    }
    await this.assertPeutGererCompany(user, postuler.offre.companyId);

    if (STATUTS_CANDIDATURE_CLOTURES.includes(postuler.statut_candidature)) {
      ExceptionFactory.badRequest(
        `Impossible de planifier un entretien pour une candidature ${postuler.statut_candidature.toLowerCase()}`,
      );
    }

    const duree = dto.dureeMinutes ?? DUREE_PAR_DEFAUT;
    const { debut, fin } = this.calculerPeriode(dto.dateDebut, duree);

    const saved = await this.dataSource.transaction(async (manager) => {
      await this.verifierCreneau(manager, {
        companyId: postuler.offre.companyId,
        etudiantId: postuler.etudiantId,
        debut,
        fin,
      });

      const rdv = manager.create(RendezVous, {
        postulerId: postuler.id,
        companyId: postuler.offre.companyId,
        etudiantId: postuler.etudiantId,
        dateDebut: debut,
        dateFin: fin,
        dureeMinutes: duree,
        lieu: dto.lieu ?? null,
        lienVisio: dto.lienVisio ?? null,
        note: dto.note ?? null,
        create_by: user.id,
      });
      return manager.save(rdv);
    });

    const rdv = await this.findOneOrFail(saved.id);
    await this.notifierEtudiant(
      rdv,
      NotificationType.ENTRETIEN_PLANIFIE,
      'Entretien planifié',
      `Un entretien pour l'offre "${rdv.postuler.offre.titre}" est prévu le ${this.formatLocal(rdv.dateDebut)}.`,
    );
    return rdv;
  }

  async reprogrammer(
    id: string,
    dto: ReprogrammerRendezVousDto,
    user: CurrentUser,
  ): Promise<RendezVous> {
    const rdv = await this.findOneOrFail(id);
    await this.assertPeutGererCompany(user, rdv.companyId);
    this.assertActif(rdv);

    const duree = dto.dureeMinutes ?? rdv.dureeMinutes;
    const { debut, fin } = this.calculerPeriode(dto.dateDebut, duree);

    await this.dataSource.transaction(async (manager) => {
      await this.verifierCreneau(manager, {
        companyId: rdv.companyId,
        etudiantId: rdv.etudiantId,
        debut,
        fin,
        exclureId: rdv.id,
      });
      await manager.update(RendezVous, rdv.id, {
        dateDebut: debut,
        dateFin: fin,
        dureeMinutes: duree,
        // L'étudiant doit reconfirmer le nouveau créneau.
        statut_rdv: StatutRendezVous.PLANIFIE,
        updated_by: user.id,
      });
    });

    const updated = await this.findOneOrFail(id);
    await this.notifierEtudiant(
      updated,
      NotificationType.ENTRETIEN_REPROGRAMME,
      'Entretien reprogrammé',
      `Votre entretien pour l'offre "${updated.postuler.offre.titre}" a été déplacé au ${this.formatLocal(updated.dateDebut)}.`,
    );
    return updated;
  }

  async confirmer(id: string, user: CurrentUser): Promise<RendezVous> {
    const rdv = await this.findOneOrFail(id);
    if (rdv.etudiant.userId !== user.id) {
      ExceptionFactory.forbidden(
        "Seul l'étudiant convoqué peut confirmer cet entretien",
      );
    }
    this.assertActif(rdv);
    if (rdv.dateDebut.getTime() <= Date.now()) {
      ExceptionFactory.badRequest('Cet entretien est déjà passé');
    }

    await this.rdvRepository.update(id, {
      statut_rdv: StatutRendezVous.CONFIRME,
      updated_by: user.id,
    });
    rdv.statut_rdv = StatutRendezVous.CONFIRME;

    await this.notifierCompany(
      rdv,
      NotificationType.ENTRETIEN_CONFIRME,
      'Entretien confirmé',
      `Le candidat a confirmé l'entretien du ${this.formatLocal(rdv.dateDebut)}.`,
    );
    return rdv;
  }

  async annuler(
    id: string,
    dto: AnnulerRendezVousDto,
    user: CurrentUser,
  ): Promise<RendezVous> {
    const rdv = await this.findOneOrFail(id);
    const estEtudiant = rdv.etudiant.userId === user.id;
    if (!estEtudiant) {
      await this.assertPeutGererCompany(user, rdv.companyId);
    }
    this.assertActif(rdv);

    await this.rdvRepository.update(id, {
      statut_rdv: StatutRendezVous.ANNULE,
      motifAnnulation: dto.motif ?? null,
      updated_by: user.id,
    });
    rdv.statut_rdv = StatutRendezVous.ANNULE;
    rdv.motifAnnulation = dto.motif ?? null;

    const message = `L'entretien du ${this.formatLocal(rdv.dateDebut)} a été annulé${dto.motif ? ` : ${dto.motif}` : '.'}`;
    if (estEtudiant) {
      await this.notifierCompany(
        rdv,
        NotificationType.ENTRETIEN_ANNULE,
        'Entretien annulé par le candidat',
        message,
      );
    } else {
      await this.notifierEtudiant(
        rdv,
        NotificationType.ENTRETIEN_ANNULE,
        'Entretien annulé',
        message,
      );
    }
    return rdv;
  }

  async findAll(
    user: CurrentUser,
    filtre: FiltreRendezVousDto,
  ): Promise<RendezVous[]> {
    const where: FindOptionsWhere<RendezVous> = await this.accessWhere(user);
    if (filtre.statut) where.statut_rdv = filtre.statut;
    if (filtre.du || filtre.au) {
      where.dateDebut = Between(
        filtre.du ? new Date(filtre.du) : new Date(0),
        filtre.au ? new Date(filtre.au) : new Date('9999-12-31'),
      );
    }
    return this.rdvRepository.find({
      where,
      relations: {
        postuler: { offre: true },
        company: true,
        etudiant: { user: true },
      },
      order: { dateDebut: 'ASC' },
    });
  }

  async findOne(id: string, user: CurrentUser): Promise<RendezVous> {
    const rdv = await this.rdvRepository.findOne({
      where: { id, ...(await this.accessWhere(user)) },
      relations: {
        postuler: { offre: true },
        company: true,
        etudiant: { user: true },
      },
    });
    // 404 même si le RDV existe mais n'est pas accessible.
    if (!rdv) {
      ExceptionFactory.notFound('Rendez-vous', id);
    }
    return rdv;
  }

  /* ====================== Vérification du créneau ========================= */

  /**
   * Règles :
   * 1. le jour local doit correspondre à un jour de disponibilité de l'entreprise ;
   * 2. le créneau [début, fin) doit tenir entièrement dans UNE plage horaire de ce jour ;
   * 3. aucun autre RDV actif de l'entreprise ne doit le chevaucher ;
   * 4. aucun autre RDV actif de l'étudiant ne doit le chevaucher.
   *
   * Exécutée dans une transaction protégée par des verrous consultatifs
   * (par entreprise puis par étudiant, toujours dans cet ordre) pour que
   * deux réservations simultanées ne puissent pas prendre le même créneau.
   */
  private async verifierCreneau(
    manager: EntityManager,
    params: {
      companyId: string;
      etudiantId: string;
      debut: Date;
      fin: Date;
      exclureId?: string;
    },
  ): Promise<void> {
    const { companyId, etudiantId, debut, fin, exclureId } = params;
    const tz = getRdvTimezone();

    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `rdv:company:${companyId}`,
    ]);
    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `rdv:etudiant:${etudiantId}`,
    ]);

    // 1 & 2 — jour et heure dans les disponibilités
    const localDebut = toLocalParts(debut, tz);
    const localFin = toLocalParts(fin, tz);
    const finMinutes =
      localFin.date === localDebut.date
        ? localFin.minutes
        : localFin.minutes === 0
          ? 24 * 60 // se termine pile à minuit
          : -1;
    if (finMinutes < 0) {
      ExceptionFactory.badRequest(
        "L'entretien doit commencer et se terminer le même jour",
      );
    }

    const plages = await manager.find(CompanyDisponibilite, {
      where: { companyId, jour: localDebut.jour },
      order: { heureDebut: 'ASC' },
    });
    if (plages.length === 0) {
      ExceptionFactory.badRequest(
        `L'entreprise n'est pas disponible le ${JOURS[localDebut.jour]}`,
      );
    }
    const dansUnePlage = plages.some(
      (p) =>
        hhmmToMinutes(p.heureDebut) <= localDebut.minutes &&
        finMinutes <= hhmmToMinutes(p.heureFin),
    );
    if (!dansUnePlage) {
      const horaires = plages
        .map((p) => `${p.heureDebut}–${p.heureFin}`)
        .join(', ');
      ExceptionFactory.badRequest(
        `Le créneau ${minutesToHhmm(localDebut.minutes)}–${minutesToHhmm(finMinutes)} est hors des disponibilités de l'entreprise le ${JOURS[localDebut.jour]} (${horaires})`,
      );
    }

    // 3 & 4 — chevauchements
    const base: FindOptionsWhere<RendezVous> = {
      statut_rdv: In(STATUTS_RDV_ACTIFS),
      dateDebut: LessThan(fin),
      dateFin: MoreThan(debut),
      ...(exclureId ? { id: Not(exclureId) } : {}),
    };

    const conflitCompany = await manager.findOne(RendezVous, {
      where: { ...base, companyId },
      order: { dateDebut: 'ASC' },
    });
    if (conflitCompany) {
      ExceptionFactory.conflict(
        `L'entreprise a déjà un entretien de ${this.formatHeure(conflitCompany.dateDebut)} à ${this.formatHeure(conflitCompany.dateFin)} sur ce créneau`,
      );
    }

    const conflitEtudiant = await manager.findOne(RendezVous, {
      where: { ...base, etudiantId },
    });
    if (conflitEtudiant) {
      ExceptionFactory.conflict(
        `Le candidat a déjà un entretien de ${this.formatHeure(conflitEtudiant.dateDebut)} à ${this.formatHeure(conflitEtudiant.dateFin)} sur ce créneau`,
      );
    }
  }

  private calculerPeriode(dateDebut: string, duree: number) {
    const debut = new Date(dateDebut);
    if (Number.isNaN(debut.getTime())) {
      ExceptionFactory.badRequest('dateDebut invalide');
    }
    if (debut.getTime() <= Date.now()) {
      ExceptionFactory.badRequest(
        "La date de l'entretien doit être dans le futur",
      );
    }
    return { debut, fin: new Date(debut.getTime() + duree * 60_000) };
  }

  /* ============================== Helpers ================================= */

  private assertActif(rdv: RendezVous): void {
    if (!STATUTS_RDV_ACTIFS.includes(rdv.statut_rdv)) {
      ExceptionFactory.badRequest(
        `Ce rendez-vous est ${rdv.statut_rdv.toLowerCase()} et ne peut plus être modifié`,
      );
    }
  }

  private async accessWhere(
    user: CurrentUser,
  ): Promise<FindOptionsWhere<RendezVous>> {
    if (ROLES_GESTION_GLOBALE.includes(user.role)) return {};
    if (user.role === Roles.RH) {
      return { companyId: await this.getCompanyIdOfUser(user.id) };
    }
    if (user.role === Roles.ETUDIANT) {
      return { etudiant: { userId: user.id } };
    }
    ExceptionFactory.forbidden('Accès refusé');
  }

  private async assertPeutGererCompany(
    user: CurrentUser,
    companyId: string,
  ): Promise<void> {
    if (ROLES_GESTION_GLOBALE.includes(user.role)) return;
    if (
      user.role === Roles.RH &&
      (await this.getCompanyIdOfUser(user.id)) === companyId
    ) {
      return;
    }
    ExceptionFactory.forbidden(
      'Vous ne pouvez gérer que les entretiens de votre entreprise',
    );
  }

  private async getCompanyIdOfUser(userId: string): Promise<string> {
    const company = await this.companyRepository.findOne({
      where: { user_id: userId },
      select: { id: true },
    });
    if (!company) {
      ExceptionFactory.forbidden('Aucune entreprise associée à ce compte');
    }
    return company.id;
  }

  private async findOneOrFail(id: string): Promise<RendezVous> {
    const rdv = await this.rdvRepository.findOne({
      where: { id },
      relations: { postuler: { offre: true }, company: true, etudiant: true },
    });
    if (!rdv) {
      ExceptionFactory.notFound('Rendez-vous', id);
    }
    return rdv;
  }

  private formatLocal(date: Date): string {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone: getRdvTimezone(),
      dateStyle: 'full',
      timeStyle: 'short',
    }).format(date);
  }

  private formatHeure(date: Date): string {
    return minutesToHhmm(toLocalParts(date).minutes);
  }

  private async notifierEtudiant(
    rdv: RendezVous,
    type: NotificationType,
    titre: string,
    message: string,
  ) {
    await this.notifier(rdv.etudiant?.userId, rdv, type, titre, message);
  }

  private async notifierCompany(
    rdv: RendezVous,
    type: NotificationType,
    titre: string,
    message: string,
  ) {
    await this.notifier(rdv.company?.user_id, rdv, type, titre, message);
  }

  /** Une notification ratée ne doit pas faire échouer l'opération principale. */
  private async notifier(
    userId: string | undefined,
    rdv: RendezVous,
    type: NotificationType,
    titre: string,
    message: string,
  ) {
    if (!userId) return;
    try {
      await this.notificationService.create({
        userId,
        type,
        titre,
        message,
        data: { rendezVousId: rdv.id, postulerId: rdv.postulerId },
      });
    } catch (err) {
      this.logger.warn(
        `Notification ${type} non envoyée pour le RDV ${rdv.id} : ${(err as Error).message}`,
      );
    }
  }
}
