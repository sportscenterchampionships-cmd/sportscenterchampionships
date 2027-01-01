import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { Competition, StandingRow } from '../../models/app.interface';
import { CompetitionService } from '../../services/competition/competition.service';
import { toMessage } from '../../services/core/errors';

/** Clasificación calculada al vuelo con los resultados. Sirve como página y como pestaña incrustada. */
@Component({
  selector: 'app-classification',
  standalone: true,
  imports: [BackButtonComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './classification.component.html',
  styleUrls: ['./classification.component.css'],
})
export class ClassificationComponent implements OnInit {
  private comps = inject(CompetitionService);
  private route = inject(ActivatedRoute);

  @Input() competitionId: string | null = null;
  @Input() embedded = false;

  readonly rows = signal<StandingRow[]>([]);
  readonly competition = signal<Competition | null>(null);
  readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    const id = this.competitionId ?? this.route.snapshot.paramMap.get('id');
    if (!id) return;
    try {
      const [detail, rows] = await Promise.all([this.comps.get(id), this.comps.standings(id)]);
      this.competition.set(detail.competition);
      this.rows.set(rows);
    } catch (e) {
      this.error.set(toMessage(e));
    }
  }
}
