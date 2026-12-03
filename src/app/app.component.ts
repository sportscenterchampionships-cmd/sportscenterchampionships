import { Component, effect, inject, untracked } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AuthService } from './services/auth/auth.service';
import { InviteService } from './services/invite/invite.service';
import { NotificationService } from './services/notification/notification.service';
import { SchedulerService } from './services/scheduler/scheduler.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  templateUrl: './app.component.html',
})
export class AppComponent {
  private auth = inject(AuthService);
  private notifs = inject(NotificationService);
  private scheduler = inject(SchedulerService);

  constructor() {
    inject(InviteService); // empieza a escuchar ?invite=... en cualquier ruta

    // al entrar/salir un usuario: recargar su bandeja y (en modo mock) arrancar/parar los procesos automáticos
    effect(() => {
      const id = this.auth.userId();
      untracked(() => {
        void this.notifs.reset();
        if (id) this.scheduler.start();
        else this.scheduler.stop();
      });
    });
  }
}
