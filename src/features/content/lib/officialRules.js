// Reglamento oficial de Free Fire que va en el PDF. Es el documento de la organización, con clasificatoria y Gran Final;
// `officialRules` cambia solo los puntos que dependen del formato. **Así** se marca la negrita, una lista es una viñeta
// por elemento y '@tabla' es la tabla de puntos por posición.
import { NUMBERS } from './prepareRules.js'

const DOCUMENT = [
  {
    title: 'Estructura, Inscripción y el Capitán',
    items: [
      [
        '**Estructura de la escuadra:** Cada equipo deberá registrar obligatoriamente a cuatro (4) jugadores titulares y podrá contar opcionalmente con un (1) suplente oficial, debidamente inscrito en la plataforma.',
      ],
      [
        '**El Capitán como único interlocutor:** El capitán será el único canal oficial de comunicación con los árbitros y la administración. La escuadra deberá registrar un número de WhatsApp de contacto y un número de Yape para recibir premios; ambos podrán ser iguales o diferentes. La institución educativa y la carrera serán datos opcionales.',
        'El nombre registrado como titular del comprobante debe ser el de la persona que paga la inscripción y recibirá los premios del equipo. El número de Yape para premios deberá estar a nombre de esa misma persona.',
      ],
      [
        '**Validación de inscripción:** La inscripción solo se considerará válida y confirmada tras la verificación del comprobante de pago por parte del comité organizador.',
      ],
      [
        '**Cupos y distribución:** El torneo contará con un cupo inicial de veinticuatro (24) escuadras, distribuidas en dos (2) salas clasificatorias de hasta doce (12) escuadras cada una.',
        'La organización podrá ampliar el cupo habilitando salas clasificatorias adicionales. Cualquier ampliación será comunicada antes del cierre de inscripciones y del inicio de la competencia, indicando la distribución de equipos y la cantidad de clasificados por sala, manteniendo un máximo de doce (12) escuadras en la Gran Final.',
      ],
    ],
  },
  {
    title: 'Modalidad de Juego y Mapas',
    items: [
      [
        '**Battle Royale clásico:** Las partidas se disputarán en mapa abierto bajo las mismas condiciones y dinámicas del modo clasificatoria oficial.',
      ],
      [
        '**Selección y rotación de mapas:** Los mapas podrán variar entre partidas y serán definidos por la organización al configurar cada sala, tanto en la fase clasificatoria como en la Gran Final.',
      ],
      [
        '**Recursos sin restricción:** Los jugadores podrán utilizar todas las armas, aditamentos, habilidades de personajes y recursos disponibles dentro del mapa. No se aplican restricciones de equipamiento.',
      ],
    ],
  },
  {
    title: 'Dispositivos, Plataforma y Juego Limpio',
    items: [
      [
        '**Dispositivos móviles exclusivos:** Todos los competidores deberán jugar obligatoriamente desde celulares o tablets táctiles. Queda terminantemente prohibido el uso de emuladores en PC (BlueStacks, Nox, etc.), mandos externos, gatillos físicos con macros o periféricos que otorguen ventaja antideportiva.',
      ],
      [
        '**Tolerancia cero a alteraciones:** El uso de programas de terceros, scripts, antenas, texturas modificadas o cualquier alteración del juego resultará en la **descalificación inmediata de la escuadra y el baneo permanente** de todos sus integrantes de futuras ediciones.',
      ],
      [
        '**Modalidad virtual:** Todo el desarrollo de las partidas se realizará en modalidad virtual, en salas privadas creadas por la administración.',
      ],
    ],
  },
  {
    title: 'Formato de Competencia y Fases',
    items: [
      [
        '**Ronda preliminar (Fase clasificatoria):** Las escuadras se distribuirán inicialmente en **dos (2) salas de hasta doce (12) equipos cada una**. Cada sala disputará **dos (2) partidas**.',
        'Al finalizar ambas partidas, se sumarán los **puntos por posición y eliminaciones** obtenidos por cada escuadra. Clasificarán a la Gran Final los **seis (6) equipos con mayor puntaje acumulado de cada sala**, para un máximo de **doce (12) finalistas**. Los empates se resolverán conforme a la sección 7.',
        'Si se habilitan salas clasificatorias adicionales, la organización comunicará previamente la **cantidad de clasificados por sala**, conforme al punto 1.4. Cada sala mantendrá sus **dos (2) partidas clasificatorias** y la Gran Final conservará un máximo de **doce (12) escuadras**.',
      ],
      [
        '**Inicio de la Gran Final:** Todos los equipos clasificados comenzarán esta fase con **cero (0) puntos**. Los puntos, eliminaciones y Booyahs obtenidos en la fase clasificatoria **no se trasladarán a la Gran Final** ni se utilizarán para sus desempates.',
        'Los resultados clasificatorios se conservarán únicamente como historial y fundamento del pase a la siguiente fase.',
      ],
      [
        '**Gran Final:** Se disputará a **tres (3) partidas** en mapas rotativos. La clasificación definitiva y el podio de ganadores se determinarán por la sumatoria acumulada de puntos obtenidos **exclusivamente en estas tres partidas**.',
      ],
    ],
  },
  {
    title: 'Gestión de Salas, Asignación de Slots y Seguridad',
    items: [
      [
        '**Entrega de credenciales:** El ID y la contraseña de cada sala privada se enviarán al **WhatsApp de contacto registrado por la escuadra** quince (15) minutos antes de la hora fijada.',
        'El mensaje incluirá el slot asignado al equipo. Será responsabilidad del capitán compartir estos datos únicamente con los integrantes inscritos que participarán en la partida.',
      ],
      [
        '**Puntualidad y tolerancia:** Se otorgarán exactamente diez (10) minutos de tolerancia para el ingreso a la sala. Vencido este plazo, la partida iniciará puntualmente. Partida iniciada no se reinicia bajo ningún motivo.',
      ],
      [
        '**Ingreso y responsabilidad de la escuadra:** Cada equipo será responsable de coordinar el ingreso puntual de sus integrantes. Vencido el tiempo de tolerancia, **la partida comenzará con los jugadores presentes**, aunque alguna escuadra esté incompleta.',
        'La ausencia o demora de un integrante **no será motivo para retrasar ni reiniciar la partida**. Los jugadores que no hayan ingresado podrán participar en las siguientes partidas, siempre que estén inscritos y lleguen a tiempo.',
      ],
      [
        '**Uso del suplente:** El suplente oficial solo podrá ingresar a la sala si uno de los titulares presenta fallas técnicas acreditadas antes del inicio. No se permiten cambios de jugadores una vez iniciada la partida.',
      ],
      [
        '**Registro y control de Nicknames:** Cada jugador deberá registrar su nickname **tal como aparece en Free Fire**, incluyendo sus símbolos y caracteres especiales. No será obligatorio proporcionar el ID numérico de la cuenta en el formulario de inscripción.',
        'El ingreso estará reservado únicamente a los titulares y suplentes incluidos en la inscripción de la escuadra. Cualquier cambio de nickname deberá comunicarse a la organización antes del ingreso a la partida.',
        'Las diferencias de escritura deberán verificarse con el capitán antes de determinar si existe una infracción. Los jugadores ajenos al roster registrado no podrán participar y serán retirados de la sala.',
      ],
      [
        '**Ubicación en el Slot y preparación de la escuadra:** Al ingresar a la sala, cada jugador deberá ubicarse **de inmediato en el slot asignado a su equipo (Slot del 1 al 12)**.',
        'El capitán deberá coordinar el ingreso de sus jugadores con anticipación y verificar que quienes participarán estén **correctamente ubicados y listos antes del inicio**. Las ausencias no retrasarán la partida, conforme al punto 5.3.',
        'Los equipos que ocupen casillas incorrectas deberán reubicarse al recibir la indicación del árbitro. Si no lo hacen antes del inicio, serán **retirados de la sala**.',
      ],
      [
        '**Filtración de contraseñas:** El capitán es responsable absoluto de la privacidad de la sala. Si se detecta que las credenciales fueron filtradas a terceros o se intentó colar a un jugador externo, la escuadra será **descalificada en el acto sin derecho a reembolso**.',
      ],
    ],
  },
  {
    title: 'Sistema Oficial de Puntuación',
    items: [
      [
        '**Puntos por posición:** Al finalizar cada partida se asignarán puntos fijos de acuerdo al orden de supervivencia de la escuadra:',
        '@tabla',
      ],
      [
        '**Puntos por eliminaciones (Kills):** Se otorgará **un (1) punto por cada kill** obtenida por los integrantes participantes de la escuadra. Las eliminaciones de sus jugadores se sumarán para obtener el total de kills del equipo en esa partida.',
      ],
      [
        '**Puntaje de cada partida y fase:** El puntaje de cada partida será la suma de los **puntos por posición más los puntos por eliminaciones**.',
        'El acumulado de la fase clasificatoria comprenderá sus dos (2) partidas. El acumulado de la Gran Final comprenderá exclusivamente sus tres (3) partidas, comenzando desde cero (0) puntos.',
      ],
      [
        '**Ausencias:** Una escuadra que no participe en una partida recibirá **cero (0) puntos** en dicha partida y no recibirá puntos por posición.',
      ],
    ],
  },
  {
    title: 'Criterios de Desempate',
    items: [
      [
        '**Desempate en la Fase Clasificatoria:** Si dos o más escuadras terminan con la misma cantidad de puntos acumulados tras las dos (2) partidas, el desempate se aplicará en el siguiente orden:',
        ['**1.º Criterio:** Mayor cantidad de eliminaciones (kills) totales acumuladas en las dos partidas.', '**2.º Criterio:** Mejor posición de supervivencia en la segunda partida, correspondiente a la última partida de la fase clasificatoria.'],
        'La cantidad de Booyahs no se utilizará como criterio de desempate en esta fase.',
      ],
      [
        '**Desempate en la Gran Final:** Si dos o más escuadras terminan con la misma cantidad de puntos acumulados tras las tres (3) partidas, el desempate se aplicará en el siguiente orden:',
        ['**1.º Criterio:** Mayor cantidad de Booyahs obtenidos exclusivamente en las tres partidas de la Gran Final.', '**2.º Criterio:** Mayor cantidad de eliminaciones (kills) totales acumuladas exclusivamente en las tres partidas de la Gran Final.', '**3.º Criterio:** Mejor posición de supervivencia en la tercera partida, correspondiente a la última partida de la Gran Final.'],
        'No se considerarán los puntos, eliminaciones ni Booyahs de la fase clasificatoria para resolver empates de la Gran Final.',
      ],
      [
        '**Ausencias y empates excepcionales:** Al comparar posiciones de la última partida, una escuadra participante quedará por delante de una que no haya participado.',
        'Si los criterios anteriores no permiten resolver un empate que afecte un cupo de clasificación o un puesto premiado, la organización dispondrá una partida adicional de desempate entre los equipos involucrados.',
        'Esta partida definirá únicamente el orden entre dichos equipos y no modificará los puntajes del resto de participantes.',
      ],
    ],
  },
  {
    title: 'Conducta Deportiva y Toxicidad',
    items: [
      [
        '**Respeto mutuo:** Se exige estricto respeto hacia los árbitros, rivales y organizadores. Cualquier conducta antideportiva, insulto, provocación extrema o toxicidad en el chat global de la sala o canales del torneo será sancionada con la **deducción de puntos o la expulsión** del equipo infractor.',
      ],
    ],
  },
  {
    title: 'Premiación y Reconocimientos',
    items: [
      [
        '**Podio premiado:** Se premiará a las escuadras que alcancen el primer (1.º Campeón), segundo (2.º Subcampeón) y tercer (3.º Tercer Puesto) lugar en la clasificación definitiva de la Gran Final.',
      ],
      [
        '**Premios oficiales:** La escala de premios y reconocimientos asignados a cada posición del podio será oficializada por el comité organizador y comunicada a los capitanes antes del inicio de las partidas.',
      ],
      [
        '**Entrega de premios:** Los premios económicos serán transferidos al **número de Yape para premios registrado por cada escuadra ganadora**, tras la validación definitiva de los resultados.',
        'Este número podrá ser diferente del WhatsApp de contacto y del número utilizado para pagar la inscripción. La escuadra será responsable de verificar que el destino registrado sea correcto y de comunicar cualquier corrección antes de que se realice la transferencia.',
        'La organización realizará una única transferencia por el premio económico correspondiente a cada escuadra. La distribución interna entre sus integrantes será responsabilidad del equipo.',
      ],
    ],
  },
]

export const POSITION_POINTS = [
  ['1.º Lugar (Booyah!)', '12 puntos'], ['2.º Lugar', '9 puntos'], ['3.º Lugar', '8 puntos'], ['4.º Lugar', '7 puntos'], ['5.º Lugar', '6 puntos'], ['6.º Lugar', '5 puntos'],
  ['7.º Lugar', '4 puntos'], ['8.º Lugar', '3 puntos'], ['9.º Lugar', '2 puntos'], ['10.º Lugar', '1 punto'], ['11.º y 12.º Lugar', '0 puntos'],
]

const topicOf = (item) => /^\*\*([^*]+):\*\*/.exec(item[0])?.[1]

// Puntos que cambian en un torneo directo, por su tema.
function directItems(rounds) {
  const one = rounds === 1
  const word = NUMBERS[rounds]
  const games = `${word} (${rounds}) ${one ? 'partida' : 'partidas'}`
  const inGames = one ? '' : ` en las ${word} partidas`
  const late = '**no será motivo para retrasar ni reiniciar la partida**.'
  return {
    'Cupos y distribución': [['**Cupos y distribución:** El torneo contará con un cupo máximo de **doce (12) escuadras**, que competirán juntas en una única sala.']],
    'Selección y rotación de mapas': [[one
      ? '**Selección del mapa:** El mapa será definido por la organización al configurar la partida.'
      : '**Selección y rotación de mapas:** Los mapas podrán variar entre partidas y serán definidos por la organización al configurar cada partida.']],
    'Ingreso y responsabilidad de la escuadra': [[
      '**Ingreso y responsabilidad de la escuadra:** Cada equipo será responsable de coordinar el ingreso puntual de sus integrantes. Vencido el tiempo de tolerancia, **la partida comenzará con los jugadores presentes**, aunque alguna escuadra esté incompleta.',
      `La ausencia o demora de un integrante ${late}${one ? '' : ' Los jugadores que no hayan ingresado podrán participar en la siguiente partida, siempre que estén inscritos y lleguen a tiempo.'}`,
    ]],
    'Ronda preliminar (Fase clasificatoria)': [
      [`**Torneo directo:** La competencia se disputará en **una sola fase de ${games}**, con todas las escuadras en la misma sala.`],
      [`**Clasificación definitiva:** ${one ? 'Los **puntos por posición y eliminaciones** obtenidos en la partida determinarán' : 'Al finalizar todas las partidas, se sumarán los **puntos por posición y eliminaciones** obtenidos por cada escuadra. La tabla acumulada determinará'} la clasificación definitiva y el podio de ganadores. Los empates se resolverán conforme a la sección 7.`],
    ],
    'Inicio de la Gran Final': [],
    'Gran Final': [],
    'Puntaje de cada partida y fase': [[
      `**Puntaje de ${one ? 'la partida' : 'cada partida y acumulado'}:** El puntaje de ${one ? 'la' : 'cada'} partida será la suma de los **puntos por posición más los puntos por eliminaciones**.`,
      one ? 'El puntaje total de cada escuadra será el obtenido en esa **única partida** del torneo.' : `El puntaje total de cada escuadra será la suma de lo obtenido en las **${games}** del torneo.`,
    ]],
    'Desempate en la Fase Clasificatoria': [[
      `**Orden de desempate:** Si dos o más escuadras terminan con la misma cantidad de puntos ${one ? 'tras la partida' : `acumulados tras las ${games}`}, el desempate se aplicará en el siguiente orden:`,
      [
        `**1.º Criterio:** Mayor cantidad de Booyahs obtenidos${inGames}.`,
        `**2.º Criterio:** Mayor cantidad de eliminaciones (kills) totales${one ? '' : ` acumuladas${inGames}`}.`,
        `**3.º Criterio:** Mejor posición de supervivencia en la ${one ? '' : 'última '}partida.`,
      ],
    ]],
    'Desempate en la Gran Final': [],
    'Ausencias y empates excepcionales': [[
      `**Ausencias y empates excepcionales:** Al comparar posiciones${one ? '' : ' de la última partida'}, una escuadra participante quedará por delante de una que no haya participado.`,
      'Si los criterios anteriores no permiten resolver un empate que afecte un puesto premiado, la organización dispondrá una partida adicional de desempate entre los equipos involucrados.',
      'Esta partida definirá únicamente el orden entre dichos equipos y no modificará los puntajes del resto de participantes.',
    ]],
    'Podio premiado': [['**Podio premiado:** Se premiará a las escuadras que alcancen el primer (1.º Campeón), segundo (2.º Subcampeón) y tercer (3.º Tercer Puesto) lugar en la clasificación definitiva del torneo.']],
  }
}

export function officialRules({ mode, rounds }) {
  if (mode !== 'direct') return DOCUMENT
  if (!NUMBERS[rounds] || rounds < 1) throw new Error('Elige cuántas partidas tendrá el torneo.')
  const changes = directItems(rounds)
  return DOCUMENT.map(({ title, items }) => ({
    title: title === 'Formato de Competencia y Fases' ? 'Formato de Competencia' : title,
    items: items.flatMap((item) => changes[topicOf(item)] ?? [item]),
  }))
}
