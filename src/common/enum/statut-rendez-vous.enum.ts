export enum StatutRendezVous {
  PLANIFIE = 'PLANIFIE',
  CONFIRME = 'CONFIRME',
  ANNULE = 'ANNULE',
  TERMINE = 'TERMINE',
}

/** Statuts qui occupent réellement un créneau (pris en compte pour les chevauchements). */
export const STATUTS_RDV_ACTIFS = [
  StatutRendezVous.PLANIFIE,
  StatutRendezVous.CONFIRME,
];
