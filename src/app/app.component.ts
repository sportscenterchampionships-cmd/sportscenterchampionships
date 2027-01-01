import { Component, effect, inject, untracked } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { UpdateBannerComponent } from './components/update-banner/update-banner.component';
import { FooterComponent } from './components/footer/footer.component';
import { AuthService } from './services/auth/auth.service';
import { InviteService } from './services/invite/invite.service';
import { NotificationService } from './services/notification/notification.service';
import { SchedulerService } from './services/scheduler/scheduler.service';
import { UpdateService } from './services/update/update.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, UpdateBannerComponent, FooterComponent],
  templateUrl: './app.component.html',
})
export class AppComponent {
  private auth = inject(AuthService);
  private notifs = inject(NotificationService);
  private scheduler = inject(SchedulerService);

  constructor() {
    inject(InviteService); // empieza a escuchar ?invite=... en cualquier ruta
    inject(UpdateService); // avisa cuando hay una nueva versión de la app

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
