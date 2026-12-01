import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Game } from '../../models/app.interface';
import { GameCardComponent } from '../components/game-card/game-card.component';
import { BackButtonComponent } from '../../components/back-button/back-button.component';

@Component({
  selector: 'app-games-list',
  standalone: true,
  imports: [CommonModule, FormsModule, GameCardComponent, BackButtonComponent],
  templateUrl: './games-list.component.html',
  styleUrls: ['./games-list.component.css'],
})
export class GamesListComponent implements OnInit {
  allGames: Game[] = [];
  filteredGames: Game[] = [];

  teamFilter = '';
  sportFilter = '';
  clubFilter = '';
  statusFilter = '';
  dateFilter = '';
  sortBy: 'date' | 'status' = 'date';
  sortDir: 'asc' | 'desc' = 'asc';

  constructor(private router: Router) {}

  ngOnInit(): void {
    this.seedGames();
    this.applyFilters();
  }

  seedGames(): void {
    this.allGames = [
      { id: 1, competition_id: 1, date: '2025-01-02T18:30:00', type: 'league', sport_id: 'tennis', sport_name: 'tennis', level: 3, location: 'Club Centro', team1: { id: 101, name: 'Ace Masters', sport_id: 1, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, team2: { id: 102, name: 'Clay Warriors', sport_id: 1, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, status: 'completed', result: '6-4, 3-6, 7-6', updated_at: '', created_at: '' },
      { id: 2, competition_id: 2, date: '2025-01-05T19:00:00', type: 'friendly', sport_id: 'padel', sport_name: 'padel', level: 2, location: 'Padel Norte', team1: { id: 201, name: 'Padel Smash', sport_id: 2, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, team2: { id: 202, name: 'Golden Racket', sport_id: 2, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, status: 'scheduled', updated_at: '', created_at: '' },
      { id: 3, competition_id: 1, date: '2025-01-12T20:00:00', type: 'league', sport_id: 'tennis', sport_name: 'tennis', level: 3, location: 'Club Sur', team1: { id: 103, name: 'Topspin United', sport_id: 1, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, team2: { id: 104, name: 'Baseline Kings', sport_id: 1, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, status: 'pending', updated_at: '', created_at: '' },
      { id: 4, competition_id: 2, date: '2025-01-17T21:00:00', type: 'friendly', sport_id: 'padel', sport_name: 'padel', level: 2, location: 'Padel Este', team1: { id: 203, name: 'Red Net Padel', sport_id: 2, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, team2: { id: 204, name: 'Vibora Team', sport_id: 2, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, status: 'scheduled', updated_at: '', created_at: '' },
      { id: 5, competition_id: 3, date: '2025-02-01T18:00:00', type: 'friendly', sport_id: 'tennis', sport_name: 'tennis', level: 4, location: 'Club Oeste', team1: { id: 105, name: 'Match Point', sport_id: 1, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, team2: { id: 106, name: 'Deuce Squad', sport_id: 1, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, status: 'scheduled', updated_at: '', created_at: '' },
      { id: 6, competition_id: 4, date: '', type: 'friendly', sport_id: 'football', sport_name: 'football', level: 3, location: 'Campo Norte', team1: { id: 301, name: 'Los Tigres', sport_id: 3, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, team2: { id: 302, name: 'Azul FC', sport_id: 3, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, status: 'pending', updated_at: '', created_at: '' },
      { id: 7, competition_id: 5, date: '2025-01-23T17:00:00', type: 'league', sport_id: 'basket', sport_name: 'basket', level: 2, location: 'Pabellón Central', team1: { id: 401, name: 'Basket Bulls', sport_id: 4, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, team2: { id: 402, name: 'Hoop Heroes', sport_id: 4, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, status: 'completed', result: '82-79', updated_at: '', created_at: '' },
      { id: 8, competition_id: 6, date: '2025-01-28T20:30:00', type: 'league', sport_id: 'padel', sport_name: 'padel', level: 1, location: 'Padel Sur', team1: { id: 205, name: 'Smash Crew', sport_id: 2, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, team2: { id: 206, name: 'Cross Court', sport_id: 2, image: 'assets/images/team-default.png', gender: 'mixed', active: true, created_at: '', updated_at: '' }, status: 'scheduled', updated_at: '', created_at: '' },
    ];
  }

  applyFilters(): void {
    let list = [...this.allGames];

    if (this.teamFilter.trim()) {
      const t = this.teamFilter.trim().toLowerCase();
      list = list.filter(
        (g) =>
          g.team1?.name?.toLowerCase().includes(t) ||
          g.team2?.name?.toLowerCase().includes(t)
      );
    }

    if (this.sportFilter.trim()) {
      const s = this.sportFilter.trim().toLowerCase();
      list = list.filter((g) =>
        (g.sport_name || g.sport_id)?.toString().toLowerCase().includes(s)
      );
    }

    if (this.clubFilter.trim()) {
      const c = this.clubFilter.trim().toLowerCase();
      list = list.filter((g) => (g.location || '').toLowerCase().includes(c));
    }

    if (this.statusFilter) {
      const st = this.statusFilter.toLowerCase();
      list = list.filter((g) => (g.status || '').toLowerCase() === st);
    }

    if (this.dateFilter) {
      list = list.filter((g) => (g.date || '').startsWith(this.dateFilter));
    }

    list.sort((a, b) => {
      if (this.sortBy === 'date') {
        const da = a.date
          ? new Date(a.date).getTime()
          : this.sortDir === 'asc'
            ? Number.POSITIVE_INFINITY
            : Number.NEGATIVE_INFINITY;
        const db = b.date
          ? new Date(b.date).getTime()
          : this.sortDir === 'asc'
            ? Number.POSITIVE_INFINITY
            : Number.NEGATIVE_INFINITY;
        return this.sortDir === 'asc' ? da - db : db - da;
      }

      const sa = (a.status || '').toLowerCase();
      const sb = (b.status || '').toLowerCase();
      if (sa < sb) return this.sortDir === 'asc' ? -1 : 1;
      if (sa > sb) return this.sortDir === 'asc' ? 1 : -1;
      return 0;
    });

    this.filteredGames = list;
  }

  resetFilters(): void {
    this.teamFilter = '';
    this.sportFilter = '';
    this.clubFilter = '';
    this.statusFilter = '';
    this.dateFilter = '';
    this.sortBy = 'date';
    this.sortDir = 'asc';
    this.applyFilters();
  }

  onOpenGame(game: Game): void {
    this.router.navigate(['/game'], { state: { game } });
  }
}
