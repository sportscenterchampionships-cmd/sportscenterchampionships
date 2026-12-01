import { CommonModule } from '@angular/common';
import { Component, Input, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Team } from '../../../models/app.interface';
import { TeamCardComponent } from '../team-card/team-card.component';

@Component({
  selector: 'app-my-teams',
  standalone: true,
  imports: [CommonModule, TeamCardComponent],
  templateUrl: './my-teams.component.html',
  styleUrl: './my-teams.component.css',
})
export class MyTeamsComponent implements OnInit {
  @Input() teams: Team[] = [];

  constructor(private router: Router) {}

  ngOnInit(): void {
    if (!this.teams || this.teams.length === 0) {
      this.teams = [
        {
          id: 1,
          name: 'Equipo ejemplo',
          sport_id: 1,
          image: 'assets/images/team-default.png',
          gender: 'mixed',
          active: true,
          created_at: '',
          updated_at: '',
        },
      ];
    }
  }

  onCreateTeam(): void {
    this.router.navigate(['/team']);
  }

  onJoinTeam(): void {
    this.router.navigate(['/team/join']);
  }
}
