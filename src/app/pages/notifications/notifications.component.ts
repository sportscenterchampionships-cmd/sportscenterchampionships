import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { AppNotification } from '../../models/app.interface';
import { AuthService } from '../../services/auth/auth.service';
import { toMessage } from '../../services/core/errors';
import { NotificationService } from '../../services/notification/notification.service';
import { PushService } from '../../services/notification/push.service';
import { InstallGuideComponent } from '../components/install-guide/install-guide.component';
import { NotificationComponent } from '../components/notification/notification.component';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [NotificationComponent, BackButtonComponent, InstallGuideComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notifications.component.html',
  styleUrls: ['./notifications.component.css'],
})
export class NotificationsComponent {
  protected notifs = inject(NotificationService);
  protected push = inject(PushService);
  protected auth = inject(AuthService);
  private router = inject(Router);

  readonly error = signal<string | null>(null);

  get pushOff(): boolean {
    return this.push.supported && !this.auth.profile()?.push_enabled;
  }

  async open(n: AppNotification): Promise<void> {
    if (!n.read) await this.notifs.markRead(n.id);
    if (n.link) await this.router.navigateByUrl(n.link);
  }

  async enablePush(): Promise<void> {
    this.error.set(null);
    try {
      if (!(await this.push.requestPermission())) {
        this.error.set('El navegador ha bloqueado las notificaciones. Actívalas en los ajustes del sitio.');
        return;
      }
      await this.auth.saveProfile({ push_enabled: true });
    } catch (e) {
      this.error.set(toMessage(e));
    }
  }
}
