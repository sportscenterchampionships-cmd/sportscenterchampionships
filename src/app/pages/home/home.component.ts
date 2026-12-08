import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgClass } from '@angular/common';
import { RouterLink } from '@angular/router';
import { HeaderComponent } from '../../components/header/header.component';
import { FooterComponent } from '../../components/footer/footer.component';
import { InstallGuideComponent } from '../components/install-guide/install-guide.component';
import { SPORTS } from '../../core/domain/constants';
import { AuthService } from '../../services/auth/auth.service';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [NgClass, RouterLink, HeaderComponent, FooterComponent, InstallGuideComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.css'],
})
export class HomeComponent {
  protected auth = inject(AuthService);

  readonly sports = SPORTS;

  readonly rules: string[] = [
    'Crea tu cuenta (gratis) y completa tu perfil.',
    'Se juega por equipos: pádel de 2 jugadores o más, tenis de 1 o más.',
    'Crea un equipo o únete a uno con una solicitud o un enlace de invitación.',
    'Apunta tu equipo a una liga de tu deporte, categoría, nivel y zona.',
    'Al llegar la fecha de inicio, la app genera el calendario: una jornada por semana.',
    'Te avisamos con una semana de antelación de cada partido.',
    'El equipo local reserva pista (fuera de la app) y registra la reserva; el rival la acepta.',
    'Tras el partido, cualquiera de los dos equipos introduce el resultado y el rival lo confirma.',
    'Si hay desacuerdo, decide el organizador. Quien no se presenta, pierde el partido.',
    'La clasificación se calcula sola con los resultados.',
  ];
}
