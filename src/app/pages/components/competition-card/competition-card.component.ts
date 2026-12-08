import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { COMPETITION_STATUS_LABEL, COMPETITION_TYPE_LABEL, levelLabel, SPORT_LABEL } from '../../../core/domain/constants';
import { fmtDate } from '../../../core/logic/format';
import { CompetitionSummary } from '../../../models/app.interface';

@Component({
  selector: 'app-competition-card',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './competition-card.component.html',
  styleUrls: ['./competition-card.component.css'],
})
export class CompetitionCardComponent {
  @Input({ required: true }) competition!: CompetitionSummary;
  /** En los resultados de búsqueda la tarjeta no navega: la acción se hace con el botón de debajo. */
  @Input() clickable = true;

  readonly status = COMPETITION_STATUS_LABEL;
  readonly type = COMPETITION_TYPE_LABEL;
  readonly sport = SPORT_LABEL;
  readonly date = fmtDate;
  readonly levelLabel = levelLabel;

  get image(): string {
    return this.competition.banner_url || (this.competition.sport === 'tennis' ? 'assets/images/sample-league-tennis.jpeg' : 'assets/images/sample-league-padel.jpeg');
  }
  get canEdit(): boolean {
    return this.competition.is_organizer && this.competition.status === 'enrolling';
  }
}
