export const COPY = {
  en: {
    greeting:'Merry Christmas!', invitation:'Click a deer for a holiday cheer!',
    card:'ICQ musical holiday card', description:'The ICQ holiday card from 2002. Tap Santa and the reindeer to mix your own Christmas tune.',
    stage:'Santa and eight reindeer', controls:'Game controls', soundOn:'Turn on sound', soundOff:'Mute',
    live:'Sound on', muted:'Muted', unavailable:'Sound unavailable',
    all:'Play all', stop:'Stop', stopAll:'Stop all', pause:'Pause', resume:'Resume',
    restart:'Start over', started:'Started over', space:'Space',
    full:'Full screen', exit:'Exit full screen', zoom:'Zoom', plus:'Zoom in', minus:'Zoom out',
    fit:'Show the whole scene', pan:'Pan the scene', overview:'Show everyone',
    hint:'Click Santa and the reindeer', menu:'Menu', close:'Close', language:'Language', auto:'Automatic',
    tips:'Tap Santa or a reindeer to start or stop their part. Drag to move the scene and pinch to zoom.',
    keys:'Keys 1 to 9 select performers from left to right. Use the arrow keys to pan and 0 to reset the view.',
    on:'is playing', off:'is resting', everyone:'Everyone is playing', nobody:'Everyone is resting',
    share:'Share the card', copied:'Link copied', shareText:'Remember the singing reindeer from ICQ? Tap them to join the band!',
    actors:['Leftmost reindeer','Second reindeer from the left','Singing reindeer','Reindeer by the moon',
      'Red-nosed reindeer','Santa','Reindeer with a triangle','Second reindeer from the right','Seated reindeer on the right']
  },
  ru: {
    greeting:'С Рождеством!', invitation:'Нажми на оленя!',
    card:'Музыкальная открытка ICQ', description:'Та самая новогодняя открытка ICQ из 2002 года. Нажимайте на оленей и Санту, чтобы собрать свой оркестр.',
    stage:'Санта и восемь оленей', controls:'Управление игрой', soundOn:'Включить звук', soundOff:'Выключить звук',
    live:'Звук включён', muted:'Без звука', unavailable:'Звук недоступен',
    all:'Все вместе', stop:'Стоп', stopAll:'Выключить всех', pause:'Пауза', resume:'Продолжить',
    restart:'Начать сначала', started:'Открытка запущена сначала', space:'пробел',
    full:'На весь экран', exit:'Выйти из полноэкранного режима', zoom:'Масштаб', plus:'Увеличить', minus:'Уменьшить',
    fit:'Показать всю сцену', pan:'Переместить сцену', overview:'Показать всех',
    hint:'Нажимайте на оленей и Санту', menu:'Меню', close:'Закрыть', language:'Язык', auto:'Автоматически',
    tips:'Нажмите на оленя или Санту, чтобы включить или выключить его партию. Двигайте сцену одним пальцем, меняйте масштаб двумя.',
    keys:'Клавиши от 1 до 9 переключают персонажей слева направо. Стрелки перемещают сцену, а 0 возвращает общий вид.',
    on:'играет', off:'отдыхает', everyone:'Играют все', nobody:'Все отдыхают',
    share:'Поделиться открыткой', copied:'Ссылка скопирована', shareText:'Помнишь поющих оленей из ICQ? Нажимай на них и собирай свой оркестр!',
    actors:['Первый олень слева','Второй олень слева','Поющий олень слева','Олень под луной',
      'Олень с красным носом','Санта','Олень с треугольником','Второй олень справа','Сидящий олень справа']
  },
  es: {
    greeting:'¡Feliz Navidad!', invitation:'¡Toca un reno!',
    card:'Tarjeta navideña musical de ICQ', description:'La tarjeta navideña de ICQ de 2002. Toca a Papá Noel y a los renos para componer tu propia melodía.',
    stage:'Papá Noel y ocho renos', controls:'Controles del juego', soundOn:'Activar sonido', soundOff:'Silenciar',
    live:'Sonido activado', muted:'Sin sonido', unavailable:'Sonido no disponible',
    all:'Todos juntos', stop:'Parar', stopAll:'Parar a todos', pause:'Pausa', resume:'Continuar',
    restart:'Volver a empezar', started:'El juego ha vuelto a empezar', space:'espacio',
    full:'Pantalla completa', exit:'Salir de pantalla completa', zoom:'Zoom', plus:'Acercar', minus:'Alejar',
    fit:'Mostrar toda la escena', pan:'Mover la escena', overview:'Ver a todos',
    hint:'Toca a los renos y a Papá Noel', menu:'Menú', close:'Cerrar', language:'Idioma', auto:'Automático',
    tips:'Toca a Papá Noel o a un reno para que empiece a tocar o pare. Arrastra con un dedo y usa dos para cambiar el zoom.',
    keys:'Las teclas del 1 al 9 activan a los músicos de izquierda a derecha. Usa las flechas para mover la escena y el 0 para ver a todos.',
    on:'está tocando', off:'descansa', everyone:'Todos están tocando', nobody:'Todos descansan',
    share:'Compartir tarjeta', copied:'Enlace copiado', shareText:'¿Recuerdas a los renos de ICQ? ¡Tócalos para formar tu propia banda!',
    actors:['Primer reno por la izquierda','Segundo reno por la izquierda','Reno cantante','Reno junto a la luna',
      'Reno de la nariz roja','Papá Noel','Reno con triángulo','Segundo reno por la derecha','Reno sentado a la derecha']
  }
};

export function detectLanguage(preferences) {
  for (const tag of preferences) {
    const code = String(tag).toLowerCase().split(/[-_]/,1)[0];
    if (Object.hasOwn(COPY,code)) return code;
  }
  return 'en';
}

export function browserLanguage() {
  return detectLanguage([...(navigator.languages || []), navigator.language]);
}
