import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Game } from '../../../models/app.interface';

@Component({
  selector: 'app-game-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './game-card.component.html',
  styleUrl: './game-card.component.css',
})
export class GameCardComponent {
  @Input() game: Game | null = null;

  private router = inject(Router);

  getGameImage(sport: string): string {
    switch (sport.toLowerCase()) {
      case 'tennis':
      case 'tenis':
        return 'assets/images/sports/tennis/tennis-field-1.jpeg';
      case 'padel':
      case 'pádel':
        return 'assets/images/sports/padel/padel-field-1.jpeg';
      default:
        return 'assets/images/default-field.jpg';
    }
  }

  onOpenGame(event?: MouseEvent): void {
    event?.stopPropagation();
    if (!this.game) return;
    this.router.navigate(['/game'], { state: { game: this.game } });
  }
}
