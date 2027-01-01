import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { ACTIVE_SPORTS, GENDERS, levelOptions, ZONES } from '../../core/domain/constants';
import { CompetitionFilter, CompetitionSummary, SportKey } from '../../models/app.interface';
import { CompetitionService } from '../../services/competition/competition.service';
import { toMessage } from '../../services/core/errors';
import { CompetitionCardComponent } from '../components/competition-card/competition-card.component';

@Component({
  selector: 'app-competition-join',
  standalone: true,
  imports: [FormsModule, BackButtonComponent, CompetitionCardComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './competition-join.component.html',
  styleUrls: ['./competition-join.component.css'],
})
export class CompetitionJoinComponent implements OnInit {
  private comps = inject(CompetitionService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  readonly sports = ACTIVE_SPORTS;
  readonly genders = GENDERS;
  readonly zones = ZONES;

  filters: CompetitionFilter = { name: '', sport: '', gender: '', level: '', zone: '' };
  code = '';

  /** Niveles del deporte elegido (cada deporte tiene su escala). */
  get levels() {
    return this.filters.sport ? levelOptions(this.filters.sport as SportKey) : [];
  }

  onSportChange(): void {
    this.filters.level = '';
  }

  readonly results = signal<CompetitionSummary[]>([]);
  readonly loading = signal(false);
  readonly searched = signal(false);
  readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    const code = this.route.snapshot.queryParamMap.get('code');
    if (code) {
      this.code = code;
      await this.openByCode();
      return;
    }
    await this.search();
  }

  async search(): Promise<void> {
    this.error.set(null);
    this.loading.set(true);
    try {
      this.results.set(await this.comps.searchOpen(this.filters));
      this.searched.set(true);
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  /** Con un código válido se abre la competición privada lista para inscribir un equipo. */
  async openByCode(): Promise<void> {
    this.error.set(null);
    try {
      const c = await this.comps.findByCode(this.code);
      if (!c) {
        this.error.set('No hay ninguna competición con ese código.');
        return;
      }
      await this.router.navigate(['/competition', c.id], { queryParams: { code: this.code.trim() } });
    } catch (e) {
      this.error.set(toMessage(e));
    }
  }
}
