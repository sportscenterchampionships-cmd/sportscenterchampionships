import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ZONES } from '../../core/domain/constants';
import { SportCenter, SportsCenterFilter, ZoneKey } from '../../models/app.interface';
import { SportsCenterService } from '../../services/sports-center/sports-center.service';

/** Buscador/selector de centros. Emite el centro en cuanto se elige. */
@Component({
  selector: 'app-sport-center',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './sport-center.component.html',
  styleUrls: ['./sport-center.component.css'],
})
export class SportCenterComponent implements OnInit {
  private svc = inject(SportsCenterService);

  @Input() initialCenterId: string | null = null;
  /** Muestra solo los centros de esta zona. */
  @Input() zone: ZoneKey | '' = '';
  @Input() label = 'Centro de juego';
  @Input() optional = false;

  @Output() selected = new EventEmitter<SportCenter | null>();
  @Output() createRequested = new EventEmitter<void>();

  readonly zones = ZONES;
  readonly centers = signal<SportCenter[]>([]);
  readonly loading = signal(false);

  filter: SportsCenterFilter = { q: '', zone: '' };
  selectedId: string | null = null;

  get selectedCenter(): SportCenter | undefined {
    return this.centers().find((c) => c.id === this.selectedId);
  }

  async ngOnInit(): Promise<void> {
    this.selectedId = this.initialCenterId;
    this.filter.zone = this.zone;
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      let list = await this.svc.list(this.filter);
      // el centro ya elegido siempre debe poder verse aunque no cumpla el filtro
      if (this.selectedId && !list.some((c) => c.id === this.selectedId)) {
        const current = await this.svc.get(this.selectedId);
        if (current) list = [current, ...list];
      }
      this.centers.set(list);
    } finally {
      this.loading.set(false);
    }
  }

  onChange(id: string | null): void {
    this.selectedId = id || null;
    this.selected.emit(this.selectedCenter ?? null);
  }
}
