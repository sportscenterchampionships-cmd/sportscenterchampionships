import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { GameView } from '../../../models/app.interface';
import { GameCardComponent } from '../game-card/game-card.component';

@Component({
  selector: 'app-my-games',
  standalone: true,
  imports: [RouterLink, GameCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './my-games.component.html',
  styleUrls: ['./my-games.component.css'],
})
export class MyGamesComponent {
  @Input() games: GameView[] = [];
  @Input() title = 'Mis partidos';
  @Input() emptyTitle = 'No tienes partidos';
  @Input() emptyText = 'Crea o únete a un equipo y apúntalo a una liga para ver tus próximos partidos.';
  @Input() showCalendarLink = true;
}
