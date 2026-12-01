import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { Competition } from '../../../models/app.interface';

@Component({
  selector: 'app-competition-card',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './competition-card.component.html',
  styleUrls: ['./competition-card.component.css'],
})
export class CompetitionCardComponent {
  @Input() competition?: Competition;
  @Input() isCreator = false;

  constructor(private router: Router) {}

  editCompetition(event: MouseEvent): void {
    event.stopPropagation();
    if (!this.competition) return;
    this.router.navigate(['/competition'], { state: { competition: this.competition } });
  }

  goToClassification(): void {
    if (!this.competition?.id) return;
    this.router.navigate(['/classification', this.competition.id]);
  }
}
