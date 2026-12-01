import { Component, EventEmitter, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HeaderComponent } from '../../components/header/header.component';
import { FooterComponent } from '../../components/footer/footer.component';
import { MyGamesComponent } from '../components/my-games/my-games.component';

export type SportSlug = 'padel' | 'tennis' | 'basketball' | 'football';

export interface SportItem {
  id: number;
  slug: SportSlug;
  name: string;
  image: string;
  colorClass: string;
  nextEventLabel: string;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, HeaderComponent, FooterComponent, MyGamesComponent],
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.css'],
})
export class HomeComponent {
  @Output() sportSelected = new EventEmitter<SportItem>();

  sports: SportItem[] = [
    {
      id: 4,
      slug: 'padel',
      name: 'Pádel',
      image: 'assets/images/sports/padel/padel-player-man.jpeg',
      colorClass: 'color-padel',
      nextEventLabel: '28 Sep · 21:00',
    },
    {
      id: 3,
      slug: 'tennis',
      name: 'Tenis',
      image: 'assets/images/sports/tennis/tennis-player-woman.jpeg',
      colorClass: 'color-tenis',
      nextEventLabel: '25 Sep · 10:00',
    },
    {
      id: 2,
      slug: 'basketball',
      name: 'Baloncesto',
      image: 'assets/images/sports/basket/basket-player-man.jpeg',
      colorClass: 'color-baloncesto',
      nextEventLabel: '22 Sep · 19:30',
    },
    {
      id: 1,
      slug: 'football',
      name: 'Fútbol',
      image: 'assets/images/sports/football/football-player-woman.jpeg',
      colorClass: 'color-futbol',
      nextEventLabel: '20 Sep · 18:00',
    },
  ];

  rules: string[] = [
    'Todos los jugadores deben crear un usuario.',
    'Las ligas se juegan por equipos, no por jugadores.',
    'Puedes crear o unirte a equipos y ligas, tantas como desees.',
    'Al iniciarse una liga, se genera el calendario automáticamente.',
    'Se juega una jornada por semana (o más si hay acuerdo).',
    'Los equipos definen su disponibilidad.',
    'El equipo local organiza el partido y busca pista.',
    'La reserva de pista se hace fuera de la app de Sportify.',
    'Tras el partido, se introduce el resultado.',
    'La clasificación se actualiza automáticamente.',
    'Al finalizar la liga, se puede reiniciar o crear una nueva.',
  ];

  onSelectSport(sport: SportItem): void {
    this.sportSelected.emit(sport);
  }
}
