import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { GENDER_LABEL, levelLabel, SPORT_LABEL } from '../../../core/domain/constants';
import { TeamSummary } from '../../../models/app.interface';

@Component({
  selector: 'app-team-card',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './team-card.component.html',
  styleUrls: ['./team-card.component.css'],
})
export class TeamCardComponent {
  @Input({ required: true }) team!: TeamSummary;

  readonly gender = GENDER_LABEL;
  readonly levelLabel = levelLabel;
  readonly sport = SPORT_LABEL;

  get pending(): boolean {
    return this.team.membership === 'pending';
  }
}
