import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LevelDef, levelOptions, SPORTS } from '../../../core/domain/constants';
import { Level, SportCard, SportKey, SportLevel } from '../../../models/app.interface';

@Component({
  selector: 'app-sports-selector',
  standalone: true,
  imports: [NgClass, FormsModule],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './sports-selector.component.html',
  styleUrls: ['./sports-selector.component.css'],
})
export class SportsSelectorComponent implements OnInit {
  /** Deportes (y nivel) ya elegidos. */
  @Input() initial: SportLevel[] = [];
  @Input() showLevel = false;
  @Output() sportsSelected = new EventEmitter<SportLevel[]>();

  private readonly options: Record<string, LevelDef[]> = { padel: levelOptions('padel'), tennis: levelOptions('tennis') };

  levelsFor(sport: SportCard): LevelDef[] {
    return this.options[sport.key] ?? [];
  }

  sports: SportCard[] = SPORTS.map((s) => ({
    key: s.key,
    name: s.name,
    image: s.image,
    color: s.color,
    selected: false,
    level: null,
    disabled: !s.active,
  }));

  ngOnInit(): void {
    for (const s of this.sports) {
      const init = this.initial.find((i) => i.sport === s.key);
      if (init && !s.disabled) {
        s.selected = true;
        s.level = init.level;
      }
    }
  }

  toggleSport(sport: SportCard): void {
    if (sport.disabled) return;
    sport.selected = !sport.selected;
    if (!sport.selected) sport.level = null;
    this.emitSelected();
  }

  onLevelChange(sport: SportCard, value: Level | null): void {
    sport.level = value;
    this.emitSelected();
  }

  private emitSelected(): void {
    this.sportsSelected.emit(
      this.sports.filter((s) => s.selected).map((s): SportLevel => ({ sport: s.key as SportKey, level: s.level })),
    );
  }
}
