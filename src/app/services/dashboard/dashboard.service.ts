import { inject, Injectable } from '@angular/core';
import { GameView, PendingAction } from '../../models/app.interface';
import { Clock } from '../../core/data/clock';
import { RULES } from '../../core/domain/constants';
import { addDays, parseLocal } from '../../core/logic/dates';
import { fmtDate } from '../../core/logic/format';
import { CompetitionService } from '../competition/competition.service';
import { GameService } from '../game/game.service';
import { TeamService } from '../team/team.service';

export interface DashboardData {
  pending: PendingAction[];
  upcoming: GameView[];
  recent: GameView[];
}

const OPEN = ['scheduled', 'booking_proposed', 'booked', 'result_reported', 'disputed', 'no_show_reported'];

/** Reúne lo que necesita la pantalla principal del usuario. */
@Injectable({ providedIn: 'root' })
export class DashboardService {
  private games = inject(GameService);
  private teams = inject(TeamService);
  private competitions = inject(CompetitionService);
  private clock = inject(Clock);

  async load(): Promise<DashboardData> {
    const [mine, organizer] = await Promise.all([this.games.listMine(), this.games.listNeedingOrganizer()]);
    const [teamRequests, requests] = await Promise.all([this.teams.pendingRequests(), this.competitions.pendingRequests()]);

    return {
      pending: [...this.fromGames(mine), ...this.fromTeams(teamRequests), ...this.fromOrganizer(organizer, requests)],
      upcoming: this.upcoming(mine),
      recent: this.recent(mine),
    };
  }

  private when(v: GameView): number {
    return v.starts_at ? parseLocal(v.starts_at).getTime() : parseLocal(v.game.week_start).getTime();
  }

  upcoming(list: GameView[]): GameView[] {
    return list
      .filter((v) => v.game.status !== 'rest' && OPEN.includes(v.game.status))
      .sort((a, b) => this.when(a) - this.when(b))
      .slice(0, 6);
  }

  recent(list: GameView[]): GameView[] {
    return list
      .filter((v) => v.game.status === 'finished' || v.game.status === 'walkover')
      .sort((a, b) => (b.game.result?.reported_at ?? '').localeCompare(a.game.result?.reported_at ?? ''))
      .slice(0, 5);
  }

  private fromGames(list: GameView[]): PendingAction[] {
    const now = this.clock.now().getTime();
    const out: PendingAction[] = [];
    for (const v of list) {
      const rival = v.my_team_id === v.home.id ? v.away.name : v.home.name;
      const link = `/game/${v.game.id}`;
      const id = v.game.id;
      if (v.actions.includes('accept_booking')) {
        out.push({ id: `${id}-accept`, icon: '📍', tone: 'warning', text: `Acepta la reserva de ${rival}`, detail: `${v.location ?? ''} · ${v.competition_name}`, link });
      }
      if (v.actions.includes('confirm_result')) {
        out.push({ id: `${id}-confirm`, icon: '✅', tone: 'warning', text: `Confirma el resultado contra ${rival}`, detail: v.competition_name, link });
      }
      const announced = now >= addDays(parseLocal(v.game.week_start), -RULES.ANNOUNCE_DAYS_BEFORE).getTime();
      if (v.actions.includes('propose_booking') && v.game.status === 'scheduled' && announced) {
        out.push({ id: `${id}-book`, icon: '🎾', tone: 'info', text: `Reserva pista y avisa a ${rival}`, detail: `Jornada ${v.game.round} · semana del ${fmtDate(v.game.week_start)}`, link });
      }
      if (v.actions.includes('report_result')) {
        out.push({ id: `${id}-result`, icon: '📝', tone: 'info', text: `Introduce el resultado contra ${rival}`, detail: v.competition_name, link });
      }
    }
    return out;
  }

  private fromTeams(requests: { team: { id: string; name: string }; names: string[] }[]): PendingAction[] {
    return requests.map((r) => ({
      id: `team-${r.team.id}`,
      icon: '🙋',
      tone: 'info' as const,
      text: r.names.length === 1 ? `${r.names[0]} quiere unirse a ${r.team.name}` : `${r.names.length} jugadores quieren unirse a ${r.team.name}`,
      detail: 'Acepta o rechaza la solicitud',
      link: `/team/${r.team.id}`,
    }));
  }

  private fromOrganizer(games: GameView[], requests: { competition: { id: string; name: string }; count: number }[]): PendingAction[] {
    const out: PendingAction[] = [];
    for (const r of requests) {
      out.push({ id: `req-${r.competition.id}`, icon: '📨', tone: 'info', text: `${r.count} solicitud${r.count > 1 ? 'es' : ''} de inscripción`, detail: r.competition.name, link: `/competition/${r.competition.id}` });
    }
    for (const v of games) {
      if (v.game.status === 'scheduled') {
        // modo "el organizador reserva": las pistas de los partidos anunciados le tocan a él
        out.push({ id: `org-book-${v.game.id}`, icon: '📅', tone: 'warning', text: `Reserva pista: ${v.home.name} vs ${v.away.name}`, detail: `${v.competition_name} · jornada ${v.game.round}`, link: `/game/${v.game.id}` });
        continue;
      }
      const disputed = v.game.status === 'disputed';
      out.push({
        id: `org-${v.game.id}`,
        icon: disputed ? '⚠️' : '🚫',
        tone: 'error',
        text: disputed ? `Resultado en disputa: ${v.home.name} vs ${v.away.name}` : `Incomparecencia por confirmar: ${v.home.name} vs ${v.away.name}`,
        detail: v.competition_name,
        link: `/game/${v.game.id}`,
      });
    }
    return out;
  }
}
