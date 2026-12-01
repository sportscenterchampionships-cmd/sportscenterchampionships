import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { Team } from '../../models/app.interface';
import { TeamCardComponent } from '../components/team-card/team-card.component';

export interface TeamFilters {
  name: string;
  gender: string;
  level: string;
  sport: string;
  center: string;
}

@Component({
  selector: 'app-team-join',
  standalone: true,
  imports: [CommonModule, FormsModule, BackButtonComponent, TeamCardComponent],
  templateUrl: 'team-join.component.html',
  styleUrls: ['team-join.component.css'],
})
export class TeamJoinComponent {
  @Output() joinRequested = new EventEmitter<Team>();

  filters: TeamFilters = {
    name: '',
    gender: '',
    level: '',
    sport: '',
    center: '',
  };

  results: Team[] = [];
  hasSearched = false;
  feedbackMessage: string | null = null;

  search(): void {
    this.hasSearched = true;
    this.feedbackMessage = null;

    // TODO: sustituir por integración con servicio
    this.results = [
      { id: 1, name: 'Los Pádelistas', sport_id: 3, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' },
      { id: 2, name: 'Futboleros', sport_id: 2, image: 'assets/images/team-default.png', gender: 'male', active: true, created_at: '', updated_at: '' },
      { id: 3, name: 'Volley Queens', sport_id: 4, image: 'assets/images/team-default.png', gender: 'female', active: true, created_at: '', updated_at: '' },
    ];
  }

  requestJoin(team: Team): void {
    this.joinRequested.emit(team);
    this.feedbackMessage = `Solicitud enviada al equipo "${team.name}".`;
  }
}
