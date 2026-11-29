import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RendezVous } from './rendez-vous.entity';
import { CompanyDisponibilite } from './disponibilite.entity';
import { Postuler } from '../postuler/postuler.entity';
import Company from '../company/company.entity';
import { NotificationModule } from '../notifications/notification.module';
import { RendezVousService } from './rendez-vous.service';
import { RendezVousController } from './rendez-vous.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      RendezVous,
      CompanyDisponibilite,
      Postuler,
      Company,
    ]),
    NotificationModule,
  ],
  providers: [RendezVousService],
  controllers: [RendezVousController],
  exports: [RendezVousService],
})
export class RendezVousModule {}
