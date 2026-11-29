import { BadRequestException, ConflictException } from '@nestjs/common';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { RendezVousService, CurrentUser } from './rendez-vous.service';
import { RendezVous } from './rendez-vous.entity';
import { CompanyDisponibilite } from './disponibilite.entity';
import { Postuler } from '../postuler/postuler.entity';
import Company from '../company/company.entity';
import { NotificationService } from '../notifications/notification.service';
import { Roles } from '../common/enum/roles.enum';
import { StatutCandidature } from '../common/enum/statut-candidature.enum';
import { localToUtc, toLocalParts } from './rendez-vous.time';

describe('rendez-vous.time', () => {
  it('convertit une heure locale de Douala (UTC+1) en UTC et inversement', () => {
    const utc = localToUtc('2030-01-07', 10 * 60, 'Africa/Douala');
    expect(utc.toISOString()).toBe('2030-01-07T09:00:00.000Z');
    expect(toLocalParts(utc, 'Africa/Douala')).toEqual({
      date: '2030-01-07',
      jour: 1, // lundi
      minutes: 600,
    });
  });

  it('gère un fuseau avec heure d’été', () => {
    const utc = localToUtc('2030-07-01', 9 * 60, 'Europe/Paris');
    expect(utc.toISOString()).toBe('2030-07-01T07:00:00.000Z');
  });
});

describe('RendezVousService – création', () => {
  const COMPANY = 'company-1';
  const RH: CurrentUser = { id: 'rh-user', email: 'rh@x.cm', role: Roles.RH };
  // Lundi 7 janvier 2030 (Africa/Douala)
  const lundi = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return localToUtc('2030-01-07', h * 60 + m, 'Africa/Douala').toISOString();
  };

  let service: RendezVousService;
  let manager: jest.Mocked<
    Pick<EntityManager, 'query' | 'find' | 'findOne' | 'create' | 'save'>
  >;
  let plages: Partial<CompanyDisponibilite>[];
  let conflit: Partial<RendezVous> | null;

  beforeEach(() => {
    process.env.RDV_TIMEZONE = 'Africa/Douala';
    plages = [
      { jour: 1, heureDebut: '08:00', heureFin: '12:00' },
      { jour: 1, heureDebut: '14:00', heureFin: '17:00' },
    ];
    conflit = null;

    manager = {
      query: jest.fn().mockResolvedValue([]),
      find: jest.fn().mockImplementation(() => Promise.resolve(plages)),
      findOne: jest.fn().mockImplementation(() => Promise.resolve(conflit)),
      create: jest
        .fn()
        .mockImplementation((_e: unknown, data: Partial<RendezVous>) => data),
      save: jest.fn().mockImplementation((data: Partial<RendezVous>) => ({
        id: 'rdv-1',
        ...data,
      })),
    } as never;

    const dataSource = {
      transaction: jest.fn((cb: (m: EntityManager) => unknown) =>
        cb(manager as unknown as EntityManager),
      ),
    } as unknown as DataSource;

    const postulerRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'post-1',
        etudiantId: 'etu-1',
        statut_candidature: StatutCandidature.EN_COURS,
        offre: { companyId: COMPANY, titre: 'Dev' },
      }),
    } as unknown as Repository<Postuler>;

    const companyRepo = {
      findOne: jest.fn().mockResolvedValue({ id: COMPANY }),
    } as unknown as Repository<Company>;

    const rdvRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'rdv-1',
        dateDebut: new Date(lundi('10:00')),
        postuler: { offre: { titre: 'Dev' } },
        etudiant: { userId: 'etu-user' },
        company: { user_id: 'rh-user' },
      }),
    } as unknown as Repository<RendezVous>;

    service = new RendezVousService(
      rdvRepo,
      {} as Repository<CompanyDisponibilite>,
      postulerRepo,
      companyRepo,
      dataSource,
      { create: jest.fn() } as unknown as NotificationService,
    );
  });

  const creer = (debut: string, duree = 30) =>
    service.create(
      { postulerId: 'post-1', dateDebut: debut, dureeMinutes: duree },
      RH,
    );

  it('accepte un créneau dans une plage de disponibilité', async () => {
    await expect(creer(lundi('10:00'))).resolves.toMatchObject({ id: 'rdv-1' });
    expect(manager.save).toHaveBeenCalled();
  });

  it('refuse un jour où l’entreprise n’a aucune disponibilité', async () => {
    plages = [];
    await expect(creer(lundi('10:00'))).rejects.toThrow(
      "L'entreprise n'est pas disponible le lundi",
    );
  });

  it('refuse une heure hors plage (pause de midi)', async () => {
    await expect(creer(lundi('12:30'))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('refuse un créneau qui déborde de la fin de plage', async () => {
    await expect(creer(lundi('11:45'), 30)).rejects.toThrow(
      /hors des disponibilités/,
    );
  });

  it('refuse un chevauchement avec un autre entretien de l’entreprise', async () => {
    conflit = {
      dateDebut: new Date(lundi('09:45')),
      dateFin: new Date(lundi('10:15')),
    };
    await expect(creer(lundi('10:00'))).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('refuse une date passée', async () => {
    await expect(creer('2020-01-06T09:00:00Z')).rejects.toThrow(/futur/);
  });

  it('prend les verrous entreprise puis étudiant', async () => {
    await creer(lundi('10:00'));
    expect(manager.query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('pg_advisory_xact_lock'),
      ['rdv:company:company-1'],
    );
    expect(manager.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('pg_advisory_xact_lock'),
      ['rdv:etudiant:etu-1'],
    );
  });
});
