import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CompetitionSummary } from '../../../models/app.interface';
import { CompetitionCardComponent } from '../competition-card/competition-card.component';

@Component({
  selector: 'app-my-competitions',
  standalone: true,
  imports: [RouterLink, CompetitionCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './my-competitions.component.html',
  styleUrls: ['./my-competitions.component.css'],
})
export class MyCompetitionsComponent {
  @Input() competitions: CompetitionSummary[] = [];
}
