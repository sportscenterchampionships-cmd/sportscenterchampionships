import { ChangeDetectionStrategy, Component, OnInit, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FooterComponent } from '../../components/footer/footer.component';
import { CompetitionSummary, TeamSummary } from '../../models/app.interface';
import { AuthService } from '../../services/auth/auth.service';
import { toMessage } from '../../services/core/errors';
import { CompetitionService } from '../../services/competition/competition.service';
import { DashboardData, DashboardService } from '../../services/dashboard/dashboard.service';
import { InviteService } from '../../services/invite/invite.service';
import { NotificationService } from '../../services/notification/notification.service';
import { TeamService } from '../../services/team/team.service';
import { MyCompetitionsComponent } from '../components/my-competitions/my-competitions.component';
import { MyGamesComponent } from '../components/my-games/my-games.component';
import { MyTeamsComponent } from '../components/my-teams/my-teams.component';
import { PendingActionsComponent } from '../components/pending-actions/pending-actions.component';

@Component({
  selector: 'app-user-dashboard',
  standalone: true,
  imports: [RouterLink, FooterComponent, MyGamesComponent, MyTeamsComponent, MyCompetitionsComponent, PendingActionsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-dashboard.component.html',
  styleUrls: ['./user-dashboard.component.css'],
})
export class UserDashboardComponent implements OnInit {
  protected auth = inject(AuthService);
  protected notifs = inject(NotificationService);
  private router = inject(Router);
  private dashboard = inject(DashboardService);
  private teamsApi = inject(TeamService);
  private competitionsApi = inject(CompetitionService);
  private invites = inject(InviteService);

  readonly data = signal<DashboardData>({ pending: [], upcoming: [], recent: [] });
  readonly teams = signal<TeamSummary[]>([]);
  readonly competitions = signal<CompetitionSummary[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  private seen = -1;

  constructor() {
    // si llegan avisos nuevos (reservas, resultados...), se refresca el panel
    effect(() => {
      const n = this.notifs.items().length;
      untracked(() => {
        if (this.seen >= 0 && n !== this.seen) void this.load();
        this.seen = n;
      });
    });
  }

  async ngOnInit(): Promise<void> {
    const invite = await this.invites.consume();
    if (invite) {
      await this.router.navigateByUrl(invite);
      return;
    }
    await this.load();
  }

  async load(): Promise<void> {
    try {
      const [data, teams, competitions] = await Promise.all([this.dashboard.load(), this.teamsApi.mine(), this.competitionsApi.mine()]);
      this.data.set(data);
      this.teams.set(teams);
      this.competitions.set(competitions);
      this.error.set(null);
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.loading.set(false);
    }
  }
}
