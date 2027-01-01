import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TeamSummary } from '../../../models/app.interface';
import { TeamCardComponent } from '../team-card/team-card.component';

@Component({
  selector: 'app-my-teams',
  standalone: true,
  imports: [RouterLink, TeamCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './my-teams.component.html',
  styleUrls: ['./my-teams.component.css'],
})
export class MyTeamsComponent {
  @Input() teams: TeamSummary[] = [];
}
