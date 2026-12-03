import { inject, Injectable } from '@angular/core';
import { SportCenter, SportCenterInput, SportsCenterFilter } from '../../models/app.interface';
import { CentersRepository } from '../../core/data/repositories';
import { AuthService } from '../auth/auth.service';
import { AppError } from '../core/errors';

@Injectable({ providedIn: 'root' })
export class SportsCenterService {
  private repo = inject(CentersRepository);
  private auth = inject(AuthService);

  list(filter?: SportsCenterFilter): Promise<SportCenter[]> {
    return this.repo.list(filter);
  }

  get(id: string): Promise<SportCenter | null> {
    return this.repo.get(id);
  }

  /** Cualquier jugador puede dar de alta un centro; el resto de usuarios podrá usarlo como referencia. */
  async create(input: SportCenterInput): Promise<SportCenter> {
    const uid = this.auth.requireUserId();
    const name = input.name.trim();
    if (name.length < 3) throw new AppError('El nombre del centro es obligatorio (mínimo 3 letras).');
    if (!input.city.trim()) throw new AppError('Indica la población del centro.');
    if (!input.zone) throw new AppError('Indica la zona (Valencia o Paterna y alrededores).');
    if (input.website && !/^https?:\/\/\S+$/i.test(input.website.trim())) throw new AppError('La web debe empezar por http:// o https://');

    // evitar duplicados evidentes
    const existing = await this.repo.list({ q: name });
    if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase() && c.city.toLowerCase() === input.city.trim().toLowerCase())) {
      throw new AppError('Ya existe un centro con ese nombre en esa población. Búscalo en la lista.');
    }

    return this.repo.create(
      {
        name,
        address: input.address.trim(),
        city: input.city.trim(),
        zone: input.zone,
        phone: input.phone.trim(),
        website: input.website.trim(),
        google_maps_url: input.google_maps_url.trim() || `https://maps.google.com/?q=${encodeURIComponent(name + ' ' + input.city)}`,
      },
      uid,
    );
  }
}
