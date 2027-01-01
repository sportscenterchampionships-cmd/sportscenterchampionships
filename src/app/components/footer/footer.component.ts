import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../services/auth/auth.service';
import { NotificationService } from '../../services/notification/notification.service';
import { Router } from '@angular/router';

@Component({
  selector: 'app-footer',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './footer.component.html',
  styleUrl: './footer.component.css'
})
export class FooterComponent {
  readonly auth = inject(AuthService);
  readonly notifs = inject(NotificationService);
  private readonly router = inject(Router);
  isActive(destination: string): boolean {
    const [path, query] = this.router.url.split('?');
    if (destination.includes('?')) return this.router.url === destination;
    return path === destination && !query;
  }
  isPathActive(path: string): boolean { return this.router.url.split('?')[0] === path; }
}
