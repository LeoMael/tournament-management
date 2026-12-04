// Las salas conservan su contexto aunque cambie la edición del torneo por equipos.
export function ffRoomSettings(settings) {
  return {
    ...settings,
    edition_id: settings.ff_rooms_edition_id ?? settings.edition_id,
    registration_deadline: settings.ff_rooms_registration_deadline ?? settings.registration_deadline,
  }
}
