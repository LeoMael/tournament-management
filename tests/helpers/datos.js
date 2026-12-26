// Torneo inventado para las pruebas de pantallas. Las columnas siguen supabase/01_schema.sql y las
// migraciones 001–056; nombres, teléfonos y montos son ficticios. Cada llamada devuelve una copia
// nueva, así una prueba puede cambiar sus datos sin afectar a las demás.

export const AHORA = '2026-11-20T15:00:00-05:00'
const CREADO = '2026-11-01T10:00:00-05:00'
const EDICION = 'edicion-2026'

export const USUARIOS = {
  admin: { id: 'usuario-admin', email: 'admin@prueba.invalid' },
  editor: { id: 'usuario-editor', email: 'editor@prueba.invalid' },
  revisor_arbitro: { id: 'usuario-revisor', email: 'revisor@prueba.invalid' },
}

const PUNTOS = [12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1, 1]
const TABLA_BASES = [
  { pos: '1ro (Booyah!)', pts: '12 pts' }, { pos: '2do', pts: '9 pts' }, { pos: '3ro', pts: '8 pts' },
  { pos: '4to', pts: '7 pts' }, { pos: '5to', pts: '6 pts' }, { pos: '6to', pts: '5 pts' },
  { pos: '7mo', pts: '4 pts' }, { pos: '8vo', pts: '3 pts' }, { pos: '9no', pts: '2 pts' },
  { pos: '10mo a 12vo', pts: '1 pt' }, { pos: 'Por Asesinato (Kill)', pts: '+1 pt / Kill' },
]

let telefono = 0
const nuevoTelefono = () => `9000000${String(++telefono).padStart(2, '0')}`

function equipo(id, game_key, team_name, extra = {}) {
  return {
    id, edition_id: EDICION, game_key, team_name, captain_name: `Capitán de ${team_name}`, captain_whatsapp: nuevoTelefono(),
    prize_yape_phone: nuevoTelefono(), institution: 'UNAP', professional_school: 'Ingeniería de Sistemas', other_institution: null,
    logo_path: null, receipt_path: `pago-${id}.png`, amount_due: game_key === 'ff' ? 15 : 20, status: 'approved',
    withdrawn_at: null, withdrawal_reason: null, rejection_reason: null, observation: null, reviewed_by: null, reviewed_at: null,
    created_at: CREADO, registration_origin: 'team', individual_group_id: null, ff_confirmation_click_count: 0, ...extra,
  }
}

function integrantes(registro, apodo) {
  const total = registro.game_key === 'ff' ? 4 : 5
  return Array.from({ length: total }, (_, i) => ({
    id: `${registro.id}-j${i + 1}`, registration_id: registro.id, game_key: registro.game_key, slot: i + 1, is_substitute: false,
    nickname: `${apodo}${i + 1}`, game_player_id: `70000${registro.id.slice(-1)}${i}`, server_id: registro.game_key === 'mlbb' ? '1234' : null,
  }))
}

const cruce = (id, stage_id, round, position, extra = {}) => ({
  id, edition_id: EDICION, stage_id, group_id: null, round, position, team_a: null, team_b: null, score_a: null, score_b: null,
  best_of: 1, status: 'scheduled', scheduled_at: null, winner_id: null, ...extra,
})
// Cruce ya jugado: gana el equipo con más puntos.
const jugado = (id, stage_id, round, position, team_a, team_b, score_a, score_b, extra = {}) => cruce(id, stage_id, round, position, {
  team_a, team_b, score_a, score_b, winner_id: score_a > score_b ? team_a : team_b, status: 'completed', ...extra,
})
const resultado = (match_id, registration_id, placement, kills) => ({
  match_id, registration_id, placement, kills, points: PUNTOS[placement - 1] + kills, absent: false,
})

function sala(id, name, status, extra = {}) {
  return {
    id, edition_id: EDICION, name, status, scheduled_at: '2026-11-20T19:00:00-05:00', closes_at: '2026-11-20T18:00:00-05:00', capacity: 50,
    entry_price: 3, kill_reward: 0.5, booyah_reward: 10, cancellation_reason: '', is_announced: false, is_paused: false, show_capacity: true,
    created_at: CREADO, ...extra,
  }
}
export const inscritoSolo = (id, room_id, slot, nickname, extra = {}) => ({
  id, edition_id: EDICION, room_id, full_name: `Titular de ${nickname}`, whatsapp: nuevoTelefono(), prize_yape_phone: nuevoTelefono(), nickname,
  game_player_id: '80000001', institution: 'UNAP', professional_school: 'Derecho', receipt_path: `solo-${id}.png`, amount_due: 3, status: 'approved',
  reason: '', reviewed_by: null, reviewed_at: null, created_at: CREADO, slot, confirmation_click_count: 0, access_click_count: 0, ...extra,
})
export const salaSolo = sala

function individual(id, game_key, full_name, status, extra = {}) {
  return {
    id, edition_id: EDICION, game_key, full_name, nickname: `Apodo${id.slice(-1)}`, whatsapp: nuevoTelefono(), game_player_id: '90000001',
    institution: 'UNAP', professional_school: 'Contabilidad', other_institution: null, preferred_roles: [], receipt_path: `${id}.png`, amount_due: 4,
    status, group_id: null, assigned_role: null, terms_version: '1', terms_accepted_at: CREADO, reason: null, refund_receipt_path: null,
    refunded_at: null, created_at: CREADO, ...extra,
  }
}

export function crearDatos() {
  telefono = 0
  const registrations = [
    equipo('ff-1', 'ff', 'Lobos del Altiplano', { observation: 'Pago verificado a mano' }),
    equipo('ff-2', 'ff', 'Cóndores Rojos', { institution: 'Otra', other_institution: 'Universidad Inventada', professional_school: 'Derecho' }),
    equipo('ff-3', 'ff', 'Pumas Andinos', { professional_school: 'Medicina' }),
    equipo('ff-4', 'ff', 'Zorros Grises'),
    equipo('ff-5', 'ff', 'Vicuñas Veloces'),
    equipo('ff-6', 'ff', 'Jaguares Negros', { amount_due: 0 }), // equipo invitado: no paga
    equipo('ff-7', 'ff', 'Halcones Nocturnos', { status: 'pending', created_at: '2026-11-19T10:00:00-05:00' }),
    equipo('ff-8', 'ff', 'Búhos Sabios', { status: 'withdrawn', withdrawn_at: CREADO, withdrawal_reason: 'Se quedó sin jugadores' }),
    equipo('ml-1', 'mlbb', 'Titanes Azules'),
    equipo('ml-2', 'mlbb', 'Dragones del Lago'),
    equipo('ml-3', 'mlbb', 'Guardianes del Sol'),
    equipo('ml-4', 'mlbb', 'Sombras del Norte'),
    equipo('ml-5', 'mlbb', 'Rayos del Sur'),
    equipo('ml-6', 'mlbb', 'Truenos Dorados'),
  ]
  const apodos = { 'ff-1': 'Lobo', 'ff-2': 'Condor', 'ff-3': 'Puma', 'ff-4': 'Zorro', 'ml-1': 'Titan', 'ml-4': 'Sombra' }

  return {
    admins: Object.entries(USUARIOS).map(([role, { id, email }]) => ({ user_id: id, email, role, created_at: CREADO })),
    tournament_settings: [{
      id: 1, edition_id: EDICION, ff_rooms_edition_id: EDICION, registration_open: true, registration_deadline: '2026-12-15T23:59:00-05:00',
      ff_rooms_registration_deadline: '2026-12-15T23:59:00-05:00', solo_enabled: true, yape_number: '900000099', yape_holder: 'Cuenta de Prueba',
      yape_qr_path: null, contact_whatsapp: '900000098', whatsapp_group_url: null, updated_at: CREADO,
    }],
    games: [
      { key: 'ff', name: 'Free Fire', price: 15, max_teams: 24, starters: 4, substitutes: 1, badge: 'ESCUADRAS DE PRUEBA', scoring_table: TABLA_BASES,
        live: true, live_links: [{ platform: 'YouTube', url: 'https://ejemplo.invalid/ff-en-vivo' }], public_teams_visible: true },
      { key: 'mlbb', name: 'Mobile Legends', price: 20, max_teams: 32, starters: 5, substitutes: 2, badge: 'CINCO CONTRA CINCO', scoring_table: [],
        live: false, live_links: [], public_teams_visible: false },
    ].map((juego) => ({ is_open: true, rules_pdf_path: null, music_path: null, subtitle: '', registration_deadline: '2026-12-15T23:59:00-05:00', updated_at: CREADO, ...juego })),
    registrations,
    players: registrations.filter(({ id }) => apodos[id]).flatMap((registro) => integrantes(registro, apodos[registro.id])),

    // Free Fire: clasificatoria terminada en dos grupos y Gran Final a medio jugar.
    // MLBB: dos grupos terminados y una llave con la segunda semifinal pendiente.
    stages: [
      { id: 'ff-clasificatoria', game_key: 'ff', name: 'Clasificatoria', type: 'battle_royale', position: 0, published: true, config: {
        placement_points: PUNTOS, kill_points: 1, br_tiebreak_mode: 'qualifier', lobbies: 2, qualify_count: 2, rooms: 2, room_names: { 2: 'Grupo Lago' },
        room_of: { 'ff-1': 1, 'ff-2': 1, 'ff-5': 1, 'ff-3': 2, 'ff-4': 2, 'ff-6': 2 },
        slot_of: { 'ff-1': 2, 'ff-2': 1, 'ff-5': 3, 'ff-3': 1, 'ff-4': 3, 'ff-6': 2 },
      } },
      { id: 'ff-final', game_key: 'ff', name: 'Gran Final', type: 'battle_royale', position: 1, published: false, config: {
        placement_points: PUNTOS, kill_points: 1, br_tiebreak_mode: 'final', lobbies: 3, source_stage: 'ff-clasificatoria',
        participants: ['ff-2', 'ff-1', 'ff-4', 'ff-3'], slot_of: { 'ff-4': 1, 'ff-2': 2, 'ff-1': 3, 'ff-3': 4 },
      } },
      { id: 'ml-grupos', game_key: 'mlbb', name: 'Fase de grupos', type: 'groups', position: 0, published: true, config: { best_of: 1, groups: 2, qualify_per_group: 2 } },
      { id: 'ml-llave', game_key: 'mlbb', name: 'Llave final', type: 'single_elim', position: 1, published: false, config: {
        best_of: 3, best_of_by_round: [3, 5], third_place: true, best_of_third_place: 3, source_stage: 'ml-grupos',
      } },
    ].map((fase) => ({ edition_id: EDICION, created_at: CREADO, ...fase })),
    groups: [
      { id: 'ml-grupo-a', edition_id: EDICION, stage_id: 'ml-grupos', name: 'Grupo A' },
      { id: 'ml-grupo-b', edition_id: EDICION, stage_id: 'ml-grupos', name: 'Grupo B' },
    ],
    group_teams: [['a', 'ml-1'], ['a', 'ml-2'], ['a', 'ml-3'], ['b', 'ml-4'], ['b', 'ml-5'], ['b', 'ml-6']]
      .map(([grupo, registration_id]) => ({ group_id: `ml-grupo-${grupo}`, registration_id })),
    matches: [
      cruce('ff-c1', 'ff-clasificatoria', 1, 0, { status: 'completed' }),
      cruce('ff-c2', 'ff-clasificatoria', 2, 0, { status: 'completed' }),
      cruce('ff-f1', 'ff-final', 1, 0, { status: 'completed' }),
      cruce('ff-f2', 'ff-final', 2, 0),
      cruce('ff-f3', 'ff-final', 3, 0, { scheduled_at: '2026-11-21T20:00:00-05:00' }),
      jugado('ml-a1', 'ml-grupos', 1, 0, 'ml-1', 'ml-2', 1, 0, { group_id: 'ml-grupo-a' }),
      jugado('ml-a2', 'ml-grupos', 2, 0, 'ml-1', 'ml-3', 1, 0, { group_id: 'ml-grupo-a' }),
      jugado('ml-a3', 'ml-grupos', 3, 0, 'ml-2', 'ml-3', 1, 0, { group_id: 'ml-grupo-a' }),
      jugado('ml-b1', 'ml-grupos', 1, 1, 'ml-4', 'ml-5', 1, 0, { group_id: 'ml-grupo-b' }),
      jugado('ml-b2', 'ml-grupos', 2, 1, 'ml-4', 'ml-6', 1, 0, { group_id: 'ml-grupo-b' }),
      jugado('ml-b3', 'ml-grupos', 3, 1, 'ml-5', 'ml-6', 1, 0, { group_id: 'ml-grupo-b' }),
      jugado('ml-s1', 'ml-llave', 1, 0, 'ml-1', 'ml-5', 2, 1, { best_of: 3 }),
      cruce('ml-s2', 'ml-llave', 1, 1, { team_a: 'ml-4', team_b: 'ml-2', best_of: 3, scheduled_at: '2026-11-22T18:30:00-05:00' }),
      cruce('ml-f', 'ml-llave', 2, 0, { team_a: 'ml-1', best_of: 5 }),
      cruce('ml-3p', 'ml-llave', 0, 0, { team_a: 'ml-5', best_of: 3 }),
    ],
    match_results: [
      resultado('ff-c1', 'ff-1', 1, 5), resultado('ff-c1', 'ff-2', 2, 3), resultado('ff-c1', 'ff-5', 3, 1),
      resultado('ff-c1', 'ff-3', 1, 4), resultado('ff-c1', 'ff-4', 2, 6), resultado('ff-c1', 'ff-6', 3, 0),
      resultado('ff-c2', 'ff-1', 2, 2), resultado('ff-c2', 'ff-2', 1, 8), resultado('ff-c2', 'ff-5', 3, 2),
      resultado('ff-c2', 'ff-3', 3, 1), resultado('ff-c2', 'ff-4', 1, 7), resultado('ff-c2', 'ff-6', 2, 2),
      resultado('ff-f1', 'ff-4', 1, 3), resultado('ff-f1', 'ff-2', 2, 6), resultado('ff-f1', 'ff-1', 3, 2), resultado('ff-f1', 'ff-3', 4, 1),
      resultado('ff-f2', 'ff-2', 1, 4), resultado('ff-f2', 'ff-1', 2, 1),
    ],
    team_assignment_links: [{ id: 'vinculo-1', edition_id: EDICION, stage_id: 'ff-final', room_no: 1, match_id: null, event_id: 'evento-final', version: 'v1' }],
    ff_qualified_notice_clicks: [{ stage_id: 'ff-final', registration_id: 'ff-2', click_count: 7 }],
    ff_squad_room_access: [{ match_id: 'ff-f3', room_no: 1, game_room_id: 'SALA-778', room_password: 'clave-ficticia' }],
    ff_squad_access_clicks: [{ match_id: 'ff-f3', room_no: 1, registration_id: 'ff-1', click_count: 4 }],
    schedule_events: [
      { id: 'evento-final', edition_id: EDICION, game_key: 'ff', title: 'Transmisión de la Gran Final', starts_at: '2026-11-21T19:30:00-05:00', ends_at: '2026-11-21T22:00:00-05:00', note: 'Auditorio de prueba', created_at: CREADO },
      { id: 'evento-hoy', edition_id: EDICION, game_key: null, title: 'Reunión de capitanes', starts_at: '2026-11-20T17:00:00-05:00', ends_at: null, note: '', created_at: CREADO },
    ],

    prizes: ['ff', 'mlbb'].flatMap((game_key) => [[1, 'CAMPEÓN', 500], [2, 'SUBCAMPEÓN', 250], [3, 'TERCER LUGAR', 100]].map(([place, label, amount]) => ({
      id: `premio-${game_key}-${place}`, game_key, place, label, amount, description: '', is_announced: true, reward_text: `S/ ${amount}.00`, updated_at: CREADO,
    }))),
    game_prize_pools: [{ game_key: 'ff', amount: 850, is_announced: true, updated_at: CREADO }, { game_key: 'mlbb', amount: 850, is_announced: false, updated_at: CREADO }],
    team_prize_settlements: [],
    team_prize_payments: [],

    individual_settings: ['ff', 'mlbb'].map((game_key) => ({ game_key, is_open: true, price: 4, naming_hours: 24 })),
    individual_registrations: [
      individual('ind-1', 'ff', 'Jugadora Pendiente Uno', 'pending', { created_at: '2026-11-18T10:00:00-05:00' }),
      individual('ind-2', 'mlbb', 'Jugador Aprobado Dos', 'approved', { preferred_roles: ['jungle', 'mid'] }),
      individual('ind-3', 'ff', 'Jugadora Agrupada Tres', 'grouped', { group_id: 'grupo-ind-1' }),
    ],
    individual_groups: [{
      id: 'grupo-ind-1', edition_id: EDICION, game_key: 'ff', default_name: 'Equipo Provisional 1', team_name: 'Reclutas de Prueba', captain_id: 'ind-3',
      whatsapp_group_url: null, naming_deadline: '2026-11-25T10:00:00-05:00', status: 'draft', registration_id: null, created_at: CREADO,
    }],

    // Salas Free Fire por kills: una en juego (con resultados) y una terminada (con pagos).
    solo_rooms: [
      sala('solo-1', 'Solo Nocturna', 'playing'),
      sala('solo-2', 'Solo Inaugural', 'finished', { scheduled_at: '2026-11-21T19:00:00-05:00', closes_at: '2026-11-21T18:00:00-05:00' }),
    ],
    solo_registrations: [
      inscritoSolo('sol-1', 'solo-1', 1, 'RayoVeloz'), inscritoSolo('sol-2', 'solo-1', 2, 'NieblaFria', { access_click_count: 6 }),
      inscritoSolo('sol-3', 'solo-2', 1, 'TruenoLento'), inscritoSolo('sol-4', 'solo-2', 2, 'BrisaSuave'),
    ],
    solo_results: [
      { registration_id: 'sol-1', edition_id: EDICION, room_id: 'solo-1', kills: 6, booyah: true },
      { registration_id: 'sol-2', edition_id: EDICION, room_id: 'solo-1', kills: 2, booyah: false },
      { registration_id: 'sol-3', edition_id: EDICION, room_id: 'solo-2', kills: 4, booyah: true },
      { registration_id: 'sol-4', edition_id: EDICION, room_id: 'solo-2', kills: 3, booyah: false },
    ],
    solo_payments: [
      { id: 'pago-solo-1', edition_id: EDICION, registration_id: 'sol-3', kind: 'reward', amount: 12, paid_at: '2026-11-21T22:00:00-05:00', paid_by: 'usuario-admin', reference: 'Operación 001' },
      { id: 'pago-solo-2', edition_id: EDICION, registration_id: 'sol-4', kind: 'reward', amount: 1.5, paid_at: null, paid_by: null, reference: '' },
    ],
    solo_room_access: [{ room_id: 'solo-1', game_room_id: 'SOLO-123', room_password: 'otra-ficticia' }],

    // Sala de dúos por kills, en juego.
    duo_rooms: [{ ...sala('duo-1', 'Dúo del Sábado', 'playing', { capacity: 25, booyah_reward: 20 }), mode: 'kills', rewarded_places: 0, created_by: null }],
    duo_room_prizes: [],
    ff_room_registrations: [['duo-a', 1, 'ChispaUno', 'ChispaDos'], ['duo-b', 2, 'BrasaUno', 'BrasaDos']].map(([id, slot, nickname_1, nickname_2]) => ({
      id, edition_id: EDICION, room_kind: 'duo_kills', duo_room_id: 'duo-1', solo_top_room_id: null, room_id: 'duo-1', full_name: `Titular de ${nickname_1}`,
      whatsapp: nuevoTelefono(), prize_yape_phone: nuevoTelefono(), nickname_1, nickname_2, receipt_path: `${id}.png`, amount_due: 6, status: 'approved', slot,
      reason: '', reviewed_by: null, reviewed_at: null, created_at: CREADO, confirmation_click_count: 0, access_click_count: 0,
    })),
    ff_room_results: [['duo-a', 1, 5, 3], ['duo-b', 2, 1, 1]].map(([registration_id, placement, kills_1, kills_2]) => ({
      id: `res-${registration_id}`, registration_id, edition_id: EDICION, room_kind: 'duo_kills', room_id: 'duo-1', placement, kills_1, kills_2, booyah: placement === 1, updated_at: CREADO,
    })),
    ff_room_payments: [],
    ff_room_access: [],

    rules_sections: [
      { id: 'regla-1', game_key: 'mlbb', position: 1, title: 'Formato de la llave de prueba', highlight: 'Draft', points: ['Punto uno', 'Punto dos'], updated_at: CREADO },
      { id: 'regla-2', game_key: 'ff', position: 1, title: 'Mapas de prueba', highlight: '', points: ['Bermuda'], updated_at: CREADO },
    ],
    participation_steps: [{ id: 'paso-1', position: 1, title: 'Forma tu equipo de prueba', body: 'Reúne a tu escuadra.', detail: '' }],

    tournament_editions: [
      { id: 'edicion-2025', name: 'Copa Pasada 2025', status: 'archived', is_published: false, closed_at: '2025-12-20T10:00:00-05:00', created_at: '2025-10-01T10:00:00-05:00', started_at: '2025-10-01T10:00:00-05:00' },
      { id: EDICION, name: 'Copa de Prueba 2026', status: 'active', is_published: false, closed_at: null, created_at: CREADO, started_at: CREADO },
    ].map((edicion) => ({ slug: edicion.id, public_slug: null, description: '', cover_path: null, snapshot_version: 1, finished_at: null, ...edicion })),
    tournament_archive_records: [{ id: 1, edition_id: 'edicion-2025', source: 'registrations', data: { team_name: 'Campeones de Antaño', status: 'approved' } }],
    schema_migrations: [['001', 'Premios por juego'], ['006', 'Bolsas por juego'], ['050', 'Bolsa automática'], ['056', 'Fecha límite por juego']]
      .map(([version, description]) => ({ version, description, applied_at: CREADO })),
    audit_log: [
      { id: 1, at: '2026-11-19T10:00:00-05:00', actor: 'usuario-admin', actor_email: 'admin@prueba.invalid', table_name: 'registrations', op: 'UPDATE', row_key: 'ff-1', old_data: { status: 'pending', updated_at: 'a' }, new_data: { status: 'approved', updated_at: 'b' } },
      { id: 2, at: '2026-11-20T10:00:00-05:00', actor: null, actor_email: null, table_name: 'players', op: 'INSERT', row_key: 'ff-1-j1', old_data: null, new_data: { nickname: 'Lobo1' } },
    ],
  }
}

// Termina la Gran Final de Free Fire con podio oficial y premios confirmados (el campeón ya cobró).
export function terminarGranFinal(datos) {
  datos.match_results.push(
    resultado('ff-f2', 'ff-4', 3, 2), resultado('ff-f2', 'ff-3', 4, 0),
    resultado('ff-f3', 'ff-4', 1, 9), resultado('ff-f3', 'ff-2', 2, 1), resultado('ff-f3', 'ff-3', 3, 5), resultado('ff-f3', 'ff-1', 4, 0),
  )
  datos.matches.filter((partida) => partida.stage_id === 'ff-final').forEach((partida) => { partida.status = 'completed' })
  const podio = ['ff-4', 'ff-2', 'ff-3']
  Object.assign(datos.stages.find((fase) => fase.id === 'ff-final').config, { champion: podio[0], podium: podio })
  datos.team_prize_settlements.push({ id: 'liquidacion-ff', edition_id: EDICION, game_key: 'ff', stage_id: 'ff-final', edition_name: 'Copa de Prueba 2026', stage_name: 'Gran Final', created_at: AHORA, created_by: 'usuario-admin' })
  podio.forEach((id, i) => {
    const registro = datos.registrations.find((fila) => fila.id === id)
    datos.team_prize_payments.push({
      id: `pago-equipo-${i + 1}`, settlement_id: 'liquidacion-ff', edition_id: EDICION, registration_id: id, place: i + 1, team_name: registro.team_name,
      registered_name: registro.captain_name, prize_yape_phone: registro.prize_yape_phone, amount: [500, 250, 100][i], reward_text: '', item_text: '',
      paid_at: i === 0 ? AHORA : null, paid_by: i === 0 ? 'usuario-admin' : null, reference: '', delivered_at: null, delivered_by: null,
    })
  })
  return datos
}

// Respuestas de las funciones de la base que las pantallas llaman solo para leer.
export function crearRpc(datos) {
  const sumar = (filas, estados) => filas.filter((fila) => estados.includes(fila.status)).reduce((total, fila) => total + fila.amount_due, 0)
  return {
    current_edition_lifecycle: () => ({ id: EDICION, name: 'Copa de Prueba 2026', finished_at: null, finish_scope: 'teams', archive_scope: 'teams' }),
    current_edition_finances: () => ({
      teams: { confirmed: sumar(datos.registrations, ['approved']), pending: sumar(datos.registrations, ['pending']) },
      individuals: { confirmed: sumar(datos.individual_registrations, ['approved', 'grouped', 'registered']), pending: sumar(datos.individual_registrations, ['pending']) },
    }),
    ff_room_direct_start_available: () => true,
    list_team_assignments: () => [],
    team_prize_context: ({ p_game_key }) => ({
      edition_id: EDICION, game_key: p_game_key, stage_id: null, stage_name: null, podium: [], third_candidates: [], prizes: [],
      blocker: 'Termina todas las partidas del juego antes de confirmar premios.',
      teams: datos.registrations.filter((fila) => fila.game_key === p_game_key && fila.status === 'approved'),
    }),
  }
}
