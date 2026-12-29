'use strict';

// Демонстрационная версия для GitHub Pages. Данные хранятся в браузере.
const DB_KEY = 'pin_pages_database_v1';
const SESSION_KEY = 'pin_pages_session_v1';
const MEDIA_DB = 'pin_pages_media_v1';
const MEDIA_STORE = 'images';

let currentUser = null;
let teamCache = [];
let modulesCache = [];
let blogCache = [];
let screenshotCache = [];
let toastInstance = null;
let localDb = null;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

function escapeHtml(value = '') {
    return String(value).replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
}

function initials(name = '') {
    return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || 'Pi';
}

function roleLabel(role) {
    return ({ admin: 'Администратор', member: 'Участник команды', user: 'Пользователь' })[role] || 'Гость';
}

function statusKey(status) {
    if (/реализован$|готово|выполнено/i.test(status)) return 'done';
    if (/запланирован|проектировании/i.test(status)) return 'planned';
    return 'progress';
}

function dateSortFromText(value = '') {
    const matches = String(value).match(/\d{2}\.\d{2}\.\d{4}/g);
    if (!matches?.length) return new Date().toISOString().slice(0, 10);
    const [day, month, year] = matches[matches.length - 1].split('.');
    return `${year}-${month}-${day}`;
}

function formatDate(value = '') {
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? `${match[3]}.${match[2]}.${match[1]}` : value;
}

const initialTeam = [
    { id: 1, name: 'Леонова Анастасия', role: 'Проект-менеджер-разработчик', group: 'ПИЭ-23', photo: './images/team/leonova.jpg', description: 'Координация проекта и контроль выполнения задач.' },
    { id: 2, name: 'Вадим Алимов', role: 'Младший проектный менеджер', group: 'МОАИС-25', photo: './images/team/alimov.jpg', description: 'Помощь в планировании и организации командной работы.' },
    { id: 3, name: 'Ямщиков Юрий', role: 'Аналитик', group: 'ПМИб-23', photo: './images/team/yamshikov.jpg', description: 'Анализ предметной области, формирование требований и проверка их согласованности.' },
    { id: 4, name: 'Исаев Никита', role: 'Аналитик', group: 'ПМИб-25', photo: './images/team/isaev.jpg', description: 'Сбор и структурирование требований к функциональности сервиса.' },
    { id: 5, name: 'Лялин Олег', role: 'Проектировщик', group: 'ИВТ-24', photo: './images/team/lalin.jpg', description: 'Проектирование структуры приложения и пользовательских сценариев.' },
    { id: 6, name: 'Леонов Елисей', role: 'Проектировщик', group: 'МОАИС-25', photo: './images/team/elisey.jpg', description: 'Проработка архитектуры и структуры интерфейса.' },
    { id: 7, name: 'Герасимов Дмитрий', role: 'Тестировщик', group: 'МОАИС-24', photo: './images/team/gerasimov.jpg', description: 'Подготовка сценариев и проверка работы приложения.' },
    { id: 8, name: 'Климов Артем', role: 'Тестировщик', group: 'ПМИб-25', photo: './images/team/klimov.jpg', description: 'Проверка пользовательских сценариев и фиксация ошибок.' },
    { id: 9, name: 'Смирнова Ангелина', role: 'Разработчик-проектный менеджер', group: 'ПИЭ-23', photo: './images/team/angelina.jpg', description: 'Разработка компонентов и участие в координации работ.' },
    { id: 10, name: 'Дорофеев Игорь', role: 'Разработчик', group: 'МОАИС-23', photo: './images/team/dorofeef.jpg', description: 'Реализация программных компонентов приложения.' },
    { id: 11, name: 'Шаплов Данил', role: 'Разработчик', group: 'ПМИб-25', photo: './images/team/shaplov.jpg', description: 'Реализация и проверка функциональных компонентов.' }
];

const seedPosts = [
    {
        date: '04.09.2026 - 06.09.2026', dateSort: '2026-09-06', role: 'Проект-менеджер',
        title: 'Концепция проекта и расчёты по методике COCOMO II',
        authors: 'Леонова Анастасия - Проект-менеджер',
        text: 'Разработана концепция интерактивной карты «PiN» для поиска малопопулярных локаций и построения маршрутов. Определена целевая аудитория: творческая молодёжь, исследователи и горожане. Рассчитанная трудоёмкость составила 26,4 чел./мес. (4013 человеко-часов), а расчётная длительность - 4,2 месяца при штате из 11 человек. Сформированы детальный план работ и распределение ресурсов.'
    },
    {
        date: '04.09.2026 - 10.09.2026', dateSort: '2026-09-10', role: 'Аналитик',
        title: 'Предпроектное обследование и спецификация требований',
        authors: 'Ямщиков Юрий, Исаев Никита - Аналитики',
        text: 'Описана предметная область геоинформационных веб-сервисов. Выбран метод сбора требований - интервью с заказчиком. Проведён анализ аналогов Komoot, WalksWays и Clio. По результатам сформирована спецификация функциональных и нефункциональных требований к сервису.'
    },
    {
        date: '11.09.2026 - 16.09.2026', dateSort: '2026-09-16', role: 'Аналитик и проектировщик',
        title: 'Проектирование структуры БД и архитектуры',
        authors: 'Ямщиков Юрий, Исаев Никита, Лялин Олег, Леонов Елисей',
        text: 'Спроектирована даталогическая модель базы данных из семи взаимосвязанных таблиц: User, Location, Route, Route_Location, Media, Comment и Verification. Предусмотрены связи между объектами и индексы на внешних ключах. Определены входные и выходные данные, подготовлены структурные схемы приложения и черновой прототип пользовательского интерфейса.'
    },
    {
        date: '17.09.2026 - 20.09.2026', dateSort: '2026-09-20', role: 'Аналитик и тестировщик',
        title: 'Приёмочное тестирование и критерии готовности',
        authors: 'Герасимов Дмитрий, Климов Артем, Ямщиков Юрий',
        text: 'Определены критерии оценки готовности приложения. Подготовлены тест-кейсы и чек-листы для проверки пользовательских сценариев: работа с картой, фильтрация по уединённости, модерация материалов и переход к внешним навигаторам.'
    },
    {
        date: '17.09.2026 - 21.09.2026', dateSort: '2026-09-21', role: 'Аналитик и проектировщик',
        title: 'Первичное руководство разработчика: структура проекта',
        authors: 'Ямщиков Юрий, Исаев Никита, Лялин Олег, Леонов Елисей',
        text: 'Подготовлена первая версия руководства разработчика. В документе описана структура проекта, назначение основных частей и расположение frontend и backend. Отдельно указаны основные технологии, с которыми работает команда. Руководство подготовили аналитики и проектировщики, чтобы разработчикам было проще ориентироваться в проекте.'
    },
    {
        date: '17.09.2026 - 01.10.2026', dateSort: '2026-10-01', role: 'Разработка и тестирование',
        title: 'Спринт 1. Первый прототип и начало разработки',
        authors: 'Лялин Олег, Леонов Елисей, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Исаев Никита',
        text: 'С 17.09 по 21.09 команда разработала прототип. С 21.09 по 29.09 выполнялась разработка программного продукта. Герасимов Дмитрий и Климов Артем подготовили план тестирования, тестовые сценарии и результаты проверок. Смирнова Ангелина и Исаев Никита завершили окончательную версию руководства разработчика. Спринт завершился 01.10.2026.'
    },
    {
        date: '02.10.2026 - 15.10.2026', dateSort: '2026-10-15', role: 'Разработка и тестирование',
        title: 'Спринт 2. Следующая версия прототипа и проверка функций',
        authors: 'Лялин Олег, Леонов Елисей, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Исаев Никита',
        text: 'В начале спринта команда подготовила очередную версию прототипа. Затем продолжилась разработка программного продукта. В конце цикла Герасимов Дмитрий и Климов Артем выполнили тестирование, подготовили сценарии и зафиксировали результаты. Смирнова Ангелина и Исаев Никита продолжили работу над руководством разработчика. Спринт проходил с 02.10 по 15.10.2026.'
    },
    {
        date: '16.10.2026 - 29.10.2026', dateSort: '2026-10-29', role: 'Разработка и тестирование',
        title: 'Спринт 3. Разработка программного продукта',
        authors: 'Лялин Олег, Леонов Елисей, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Исаев Никита',
        text: 'В рамках третьего спринта команда завершила очередной этап работы над прототипом и продолжила разработку программного продукта. После разработки Герасимов Дмитрий и Климов Артем выполнили запланированные проверки и оформили результаты тестирования. Смирнова Ангелина и Исаев Никита обновили руководство разработчика. Период спринта: 16.10-29.10.2026.'
    },
    {
        date: '30.10.2026 - 12.11.2026', dateSort: '2026-11-12', role: 'Разработка и тестирование',
        title: 'Спринт 4. Очередной цикл разработки и тестирования',
        authors: 'Лялин Олег, Леонов Елисей, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Исаев Никита',
        text: 'С 30.10 по 01.11 команда работала над прототипом, после чего с 01.11 по 09.11 продолжалась разработка программного продукта. Герасимов Дмитрий и Климов Артем провели тестирование и зафиксировали результаты. Смирнова Ангелина и Исаев Никита подготовили очередное обновление руководства разработчика. Спринт завершился 12.11.2026.'
    },
    {
        date: '13.11.2026 - 26.11.2026', dateSort: '2026-11-26', role: 'Разработка и тестирование',
        title: 'Спринт 5. Продолжение реализации проекта',
        authors: 'Лялин Олег, Леонов Елисей, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Исаев Никита',
        text: 'В пятом спринте команда подготовила новую версию прототипа и продолжила разработку программного продукта. По завершении разработки Герасимов Дмитрий и Климов Артем выполнили тестовые сценарии и оформили результаты проверок. Смирнова Ангелина и Исаев Никита внесли очередные изменения в руководство разработчика. Период спринта: 13.11-26.11.2026.'
    },
    {
        date: '27.11.2026 - 10.12.2026', dateSort: '2026-12-10', role: 'Разработка и тестирование',
        title: 'Спринт 6. Завершение шестого цикла работ',
        authors: 'Лялин Олег, Леонов Елисей, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Исаев Никита',
        text: 'В шестом спринте команда выполнила очередной цикл разработки прототипа и программного продукта. Герасимов Дмитрий и Климов Артем провели тестирование, подготовили сценарии и записали результаты. Смирнова Ангелина и Исаев Никита обновили руководство разработчика. Спринт проходил с 27.11 по 10.12.2026.'
    },
    {
        date: '17.09.2026 - 23.12.2026', dateSort: '2026-12-23', role: 'Разработка и тестирование',
        title: 'Общий этап разработки и тестирования программного продукта',
        authors: 'Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Лялин Олег, Леонов Елисей',
        text: 'Общий этап включал разработку прототипов, работу над программным продуктом и проверку выполненных изменений. Работы были разделены на шесть спринтов с 17.09 по 10.12.2026. В каждом цикле команда занималась прототипом и разработкой, тестировщики проверяли результат, а руководство разработчика обновлялось. В календарном плане для общего этапа указан период с 17.09 по 23.12.2026 и статус «Выполняется».'
    }
];

const seedModules = [
    {
        number: 'Модуль 01', title: 'Интерактивная карта', status: 'Базовая часть реализована', statusKey: 'progress',
        description: 'Клиентская часть PiN построена на React и Leaflet. Карта используется для просмотра городских локаций.',
        features: ['Frontend на React', 'Отображение карты с помощью Leaflet', 'Получение данных о локациях через API']
    },
    {
        number: 'Модуль 02', title: 'Каталог локаций и пользовательские заявки', status: 'Реализован', statusKey: 'done',
        description: 'Backend предоставляет API для получения и создания объектов. Пользователь может запросить список собственных заявок.',
        features: ['GET /api/items/ - получение объектов', 'POST /api/items/ - добавление объекта', 'GET /api/items/?mine=1 - список своих заявок']
    },
    {
        number: 'Модуль 03', title: 'Регистрация и авторизация', status: 'Реализован', statusKey: 'done',
        description: 'В backend предусмотрен API для создания учётной записи и входа пользователя.',
        features: ['Регистрация и вход через /api/auth/', 'Проверка данных при входе', 'Разделение обычного пользователя и модератора в демонстрационной версии']
    },
    {
        number: 'Модуль 04', title: 'Проверка и модерация локаций', status: 'Основные операции реализованы', statusKey: 'done',
        description: 'Для объектов предусмотрены отдельные действия проверки и принятия решения модератором.',
        features: ['Подтверждение объекта через /verify/', 'Одобрение объекта через /approve/', 'Отклонение объекта через /reject/']
    },
    {
        number: 'Модуль 05', title: 'Построение маршрутов', status: 'Прототип', statusKey: 'progress',
        description: 'В проекте описан пример поиска кратчайшего пути с использованием pgRouting. Для полноценного расчёта нужно загрузить дорожную сеть и построить топологию.',
        features: ['API /api/routing/shortest-path/', 'Заготовка модели RoadEdge для дорожных сегментов', 'Требуется загрузка OSM-данных и настройка топологии']
    },
    {
        number: 'Модуль 06', title: 'Backend и хранение геоданных', status: 'Основа проекта настроена', statusKey: 'progress',
        description: 'Серверная часть проекта основана на Django и GeoDjango, данные хранятся в PostgreSQL с расширением PostGIS.',
        features: ['Django и GeoDjango для серверной части', 'PostgreSQL и PostGIS для хранения геоданных', 'GDAL, GEOS и PROJ для работы с географическими данными']
    },
    {
        number: 'Модуль 07', title: 'Поиск и фильтрация локаций', status: 'Запланирован', statusKey: 'planned',
        description: 'Раздел для отбора мест по параметрам, которые важны пользователю при планировании прогулки.',
        features: ['Поиск локаций по названию', 'Фильтр по категориям объектов', 'Отбор мест по уровню уединённости']
    },
    {
        number: 'Модуль 08', title: 'Комментарии и оценки', status: 'Запланирован', statusKey: 'planned',
        description: 'Возможность оставлять отзывы о местах и получать обратную связь от других пользователей.',
        features: ['Комментарии к карточкам локаций', 'Оценка посещённых мест', 'Проверка пользовательских материалов перед публикацией']
    }
];

const seedAccounts = [
    { id: 1, username: 'admin', email: 'admin@pin.local', displayName: 'Администратор PiN', role: 'admin', password: 'PiN-Admin-2026!', teamId: null },
    { id: 2, username: 'anastasia', email: 'anastasia@pin.local', displayName: 'Леонова Анастасия', role: 'member', password: 'Anastasia-PiN-26!', teamId: 1 },
    { id: 3, username: 'vadim', email: 'vadim@pin.local', displayName: 'Вадим Алимов', role: 'member', password: 'Vadim-PiN-2026!', teamId: 2 },
    { id: 4, username: 'yura', email: 'yura@pin.local', displayName: 'Ямщиков Юрий', role: 'member', password: 'Yura-PiN-2026!', teamId: 3 },
    { id: 5, username: 'nikita', email: 'nikita@pin.local', displayName: 'Исаев Никита', role: 'member', password: 'Nikita-PiN-26!', teamId: 4 },
    { id: 6, username: 'oleg', email: 'oleg@pin.local', displayName: 'Лялин Олег', role: 'member', password: 'Oleg-PiN-2026!', teamId: 5 },
    { id: 7, username: 'elisey', email: 'elisey@pin.local', displayName: 'Леонов Елисей', role: 'member', password: 'Elisey-PiN-26!', teamId: 6 },
    { id: 8, username: 'dmitry', email: 'dmitry@pin.local', displayName: 'Герасимов Дмитрий', role: 'member', password: 'Dmitry-PiN-26!', teamId: 7 },
    { id: 9, username: 'artem', email: 'artem@pin.local', displayName: 'Климов Артем', role: 'member', password: 'Artem-PiN-2026!', teamId: 8 },
    { id: 10, username: 'angelina', email: 'angelina@pin.local', displayName: 'Смирнова Ангелина', role: 'member', password: 'Angelina-PiN-26!', teamId: 9 },
    { id: 11, username: 'igor', email: 'igor@pin.local', displayName: 'Дорофеев Игорь', role: 'member', password: 'Igor-PiN-2026!', teamId: 10 },
    { id: 12, username: 'danil', email: 'danil@pin.local', displayName: 'Шаплов Данил', role: 'member', password: 'Danil-PiN-2026!', teamId: 11 }
];

function makeInitialDb() {
    return {
        version: 1,
        team: initialTeam,
        users: seedAccounts.map(account => ({ ...account, active: true, createdAt: '2026-09-04T00:00:00.000Z' })),
        posts: seedPosts.map((post, index) => ({ ...post, id: index + 1, createdAt: '2026-09-04T00:00:00.000Z' })),
        modules: seedModules.map((module, index) => ({ ...module, id: index + 1, updatedAt: '2026-12-29T00:00:00.000Z' })),
        screenshots: [],
        logins: []
    };
}

function saveDb() {
    try {
        localStorage.setItem(DB_KEY, JSON.stringify(localDb));
    } catch (error) {
        throw new Error('Не удалось сохранить данные в браузере. Возможно, закончилось место в хранилище.');
    }
}

function getDb() {
    if (localDb) return localDb;
    try {
        const saved = localStorage.getItem(DB_KEY);
        if (!saved) {
            localDb = makeInitialDb();
            saveDb();
        } else {
            localDb = JSON.parse(saved);
            if (!localDb.version) localDb.version = 1;
            if (!Array.isArray(localDb.team) || !localDb.team.length) localDb.team = initialTeam;
            if (!Array.isArray(localDb.users)) localDb.users = makeInitialDb().users;
            if (!Array.isArray(localDb.posts)) localDb.posts = seedPosts.map((post, index) => ({ ...post, id: index + 1 }));
            if (!Array.isArray(localDb.modules)) localDb.modules = seedModules.map((module, index) => ({ ...module, id: index + 1 }));
            if (!Array.isArray(localDb.screenshots)) localDb.screenshots = [];
            if (!Array.isArray(localDb.logins)) localDb.logins = [];
            for (const seed of seedAccounts) {
                const existing = localDb.users.find(user => user.username.toLowerCase() === seed.username);
                if (existing) {
                    existing.role = seed.role;
                    existing.teamId = seed.teamId;
                    existing.email ||= seed.email;
                    existing.active ??= true;
                } else {
                    localDb.users.push({ ...seed, active: true, createdAt: '2026-09-04T00:00:00.000Z' });
                }
            }
            // Добавляем отсутствующие записи и модули, не стирая пользовательские изменения.
            for (const post of seedPosts) {
                if (!localDb.posts.some(item => item.title === post.title)) {
                    localDb.posts.push({ ...post, id: nextId(localDb.posts), createdAt: '2026-09-04T00:00:00.000Z' });
                }
            }
            for (const module of seedModules) {
                if (!localDb.modules.some(item => item.number === module.number)) {
                    localDb.modules.push({ ...module, id: nextId(localDb.modules), updatedAt: '2026-12-29T00:00:00.000Z' });
                }
            }
            saveDb();
        }
    } catch (error) {
        console.error('Ошибка чтения локальных данных:', error);
        throw new Error('Не удалось прочитать данные этого сайта. Очистите данные сайта в браузере и перезагрузите страницу.');
    }
    return localDb;
}

function nextId(items) {
    return items.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
}

function getAccount() {
    const username = localStorage.getItem(SESSION_KEY);
    if (!username) return null;
    const account = getDb().users.find(user => user.username.toLowerCase() === username.toLowerCase() && user.active);
    if (!account) localStorage.removeItem(SESSION_KEY);
    return account || null;
}

function publicUser(account) {
    if (!account) return null;
    const member = getDb().team.find(item => item.id === account.teamId);
    return {
        id: account.id,
        username: account.username,
        email: account.email || '',
        displayName: account.displayName,
        role: account.role,
        teamName: member?.name || '',
        groupName: member?.group || '',
        projectRole: member?.role || '',
        active: account.active !== false,
        createdAt: account.createdAt || ''
    };
}

function permissionError(message = 'У этой учётной записи нет доступа к действию.') {
    const error = new Error(message);
    error.status = 403;
    return error;
}

function requireRoles(roles) {
    const account = getAccount();
    if (!account) throw permissionError('Для выполнения действия необходимо войти в аккаунт.');
    if (!roles.includes(account.role)) throw permissionError();
    return account;
}

function statusKeyFromStatus(status) {
    if (/реализован$|выполнено|готово/i.test(status)) return 'done';
    if (/запланирован|проектировании/i.test(status)) return 'planned';
    return 'progress';
}

async function api(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const route = String(url).split('?')[0];
    const body = options.body && typeof options.body === 'object' ? options.body : {};
    const db = getDb();
    const account = getAccount();

    if (route === '/health' && method === 'GET') return { ok: true, mode: 'github-pages-local' };
    if (route === '/session' && method === 'GET') return { user: publicUser(account) };

    if (route === '/auth/login' && method === 'POST') {
        const login = String(body.login || '').trim().toLowerCase();
        const user = db.users.find(item => item.username.toLowerCase() === login || String(item.email || '').toLowerCase() === login);
        if (!user) throw new Error('Пользователь с таким логином или почтой не найден.');
        if (user.active === false) throw new Error('Эта учётная запись отключена. Обратитесь к администратору.');
        if (user.password !== String(body.password || '')) throw new Error('Неверный пароль. Проверьте введённые данные.');
        localStorage.setItem(SESSION_KEY, user.username);
        db.logins.push({ username: user.username, at: new Date().toISOString() });
        db.logins = db.logins.slice(-300);
        saveDb();
        return { user: publicUser(user), message: 'Вход выполнен.' };
    }

    if (route === '/auth/logout' && method === 'POST') {
        localStorage.removeItem(SESSION_KEY);
        return { message: 'Вы вышли из аккаунта.' };
    }

    if (route === '/auth/register' && method === 'POST') {
        const displayName = String(body.displayName || '').trim();
        const username = String(body.username || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        if (displayName.length < 2) throw new Error('Укажите имя и фамилию.');
        if (!/^[a-zA-Z0-9._-]{3,24}$/.test(username)) throw new Error('Логин должен содержать от 3 до 24 латинских букв, цифр или символов . _ -.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Укажите корректную электронную почту.');
        if (password.length < 8) throw new Error('Пароль должен содержать не менее 8 символов.');
        if (password !== String(body.passwordRepeat || '')) throw new Error('Пароли не совпадают.');
        if (db.users.some(item => item.username.toLowerCase() === username.toLowerCase())) throw new Error('Этот логин уже занят.');
        if (db.users.some(item => String(item.email || '').toLowerCase() === email)) throw new Error('Аккаунт с такой почтой уже существует.');
        const created = { id: nextId(db.users), username, email, displayName, password, role: 'user', teamId: null, active: true, createdAt: new Date().toISOString() };
        db.users.push(created);
        saveDb();
        localStorage.setItem(SESSION_KEY, created.username);
        return { user: publicUser(created), message: 'Аккаунт создан.' };
    }

    if (route === '/auth/profile' && method === 'PATCH') {
        const user = requireRoles(['admin', 'member', 'user']);
        const name = String(body.displayName || '').trim();
        if (name.length < 2) throw new Error('Имя должно содержать не менее двух символов.');
        user.displayName = name;
        saveDb();
        return { user: publicUser(user), message: 'Имя сохранено.' };
    }

    if (route === '/auth/password' && method === 'PATCH') {
        const user = requireRoles(['admin', 'member', 'user']);
        if (user.password !== String(body.currentPassword || '')) throw new Error('Текущий пароль введён неверно.');
        if (String(body.newPassword || '').length < 8) throw new Error('Новый пароль должен содержать не менее 8 символов.');
        if (body.newPassword !== body.passwordRepeat) throw new Error('Новые пароли не совпадают.');
        user.password = String(body.newPassword);
        saveDb();
        return { message: 'Пароль изменён.' };
    }

    if (route === '/team' && method === 'GET') return { team: db.team };

    if (route === '/blog' && method === 'GET') {
        return { posts: [...db.posts].sort((a, b) => String(b.dateSort || dateSortFromText(b.date)).localeCompare(String(a.dateSort || dateSortFromText(a.date))) || b.id - a.id) };
    }
    if (route === '/blog' && method === 'POST') {
        const creator = requireRoles(['admin', 'member']);
        const member = db.team.find(item => item.id === creator.teamId);
        const date = String(body.date || '').trim();
        const title = String(body.title || '').trim();
        const text = String(body.text || '').trim();
        if (!date || !title || !text) throw new Error('Заполните дату, заголовок и описание записи.');
        const post = {
            id: nextId(db.posts), date, dateSort: dateSortFromText(date),
            role: creator.role === 'member' ? (member?.role || 'Участник команды') : String(body.role || 'Команда проекта'),
            title,
            authors: creator.role === 'member' ? creator.displayName : String(body.authors || creator.displayName),
            text,
            createdAt: new Date().toISOString()
        };
        db.posts.push(post);
        saveDb();
        return { message: 'Запись добавлена.', post };
    }

    const blogMatch = route.match(/^\/blog\/(\d+)$/);
    if (blogMatch && method === 'PUT') {
        requireRoles(['admin']);
        const post = db.posts.find(item => item.id === Number(blogMatch[1]));
        if (!post) throw new Error('Запись не найдена.');
        Object.assign(post, {
            date: String(body.date || post.date), dateSort: dateSortFromText(String(body.date || post.date)),
            role: String(body.role || post.role), title: String(body.title || post.title),
            authors: String(body.authors || post.authors), text: String(body.text || post.text)
        });
        saveDb();
        return { message: 'Запись обновлена.', post };
    }
    if (blogMatch && method === 'DELETE') {
        requireRoles(['admin']);
        db.posts = db.posts.filter(item => item.id !== Number(blogMatch[1]));
        saveDb();
        return { message: 'Запись удалена.' };
    }

    if (route === '/modules' && method === 'GET') return { modules: [...db.modules].sort((a, b) => a.id - b.id) };
    if (route === '/modules' && method === 'POST') {
        requireRoles(['admin', 'member']);
        const title = String(body.title || '').trim();
        const description = String(body.description || '').trim();
        const features = Array.isArray(body.features) ? body.features.map(item => String(item).trim()).filter(Boolean) : [];
        if (!title || !description || !features.length) throw new Error('Заполните название, описание и список функций модуля.');
        const module = {
            id: nextId(db.modules), number: `Модуль ${String(nextId(db.modules)).padStart(2, '0')}`,
            title, status: String(body.status || 'В разработке'), statusKey: statusKeyFromStatus(String(body.status || 'В разработке')),
            description, features, updatedAt: new Date().toISOString()
        };
        db.modules.push(module);
        saveDb();
        return { message: 'Модуль добавлен.', module };
    }

    const moduleMatch = route.match(/^\/modules\/(\d+)$/);
    if (moduleMatch && method === 'PUT') {
        requireRoles(['admin']);
        const module = db.modules.find(item => item.id === Number(moduleMatch[1]));
        if (!module) throw new Error('Модуль не найден.');
        module.title = String(body.title || module.title);
        module.description = String(body.description || module.description);
        module.status = String(body.status || module.status);
        module.statusKey = statusKeyFromStatus(module.status);
        module.features = Array.isArray(body.features) ? body.features : module.features;
        module.updatedAt = new Date().toISOString();
        saveDb();
        return { message: 'Модуль обновлён.', module };
    }
    if (moduleMatch && method === 'DELETE') {
        requireRoles(['admin']);
        db.modules = db.modules.filter(item => item.id !== Number(moduleMatch[1]));
        saveDb();
        return { message: 'Модуль удалён.' };
    }

    if (route === '/stats' && method === 'GET') {
        return { team: db.team.length, users: db.users.filter(item => item.active !== false).length, posts: db.posts.length, modules: db.modules.length, screenshots: db.screenshots.length };
    }

    if (route === '/admin/analytics' && method === 'GET') {
        requireRoles(['admin']);
        const roles = ['admin', 'member', 'user'].map(role => ({ role, count: db.users.filter(item => item.role === role && item.active !== false).length }));
        const byMonth = {};
        db.users.forEach(user => {
            const month = String(user.createdAt || '2026-09-01').slice(0, 7);
            byMonth[month] = (byMonth[month] || 0) + 1;
        });
        const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
        return {
            roles,
            registrations: Object.entries(byMonth).sort(([a], [b]) => a.localeCompare(b)).map(([month, count]) => ({ month, count })),
            lastWeekLogins: db.logins.filter(item => new Date(item.at).getTime() >= weekAgo).length,
            inactiveAccounts: db.users.filter(item => item.active === false).length
        };
    }

    if (route === '/admin/users' && method === 'GET') {
        requireRoles(['admin']);
        return { users: db.users.map(user => {
            const member = db.team.find(item => item.id === user.teamId);
            return { id: user.id, username: user.username, email: user.email || '', displayName: user.displayName, role: user.role, roleLabel: roleLabel(user.role), teamName: member?.name || '', active: user.active !== false, createdAt: user.createdAt };
        }) };
    }
    if (route === '/admin/users' && method === 'POST') {
        requireRoles(['admin']);
        const username = String(body.username || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const displayName = String(body.displayName || '').trim();
        const password = String(body.password || '');
        const role = body.role === 'member' ? 'member' : 'user';
        const teamId = role === 'member' ? Number(body.teamId) : null;
        if (!/^[a-zA-Z0-9._-]{3,24}$/.test(username)) throw new Error('Проверьте логин: от 3 до 24 допустимых символов.');
        if (!displayName || password.length < 8 || !email) throw new Error('Заполните все поля. Пароль должен содержать не менее 8 символов.');
        if (db.users.some(item => item.username.toLowerCase() === username.toLowerCase())) throw new Error('Этот логин уже занят.');
        if (db.users.some(item => String(item.email || '').toLowerCase() === email)) throw new Error('Эта почта уже используется.');
        if (role === 'member' && (!db.team.some(item => item.id === teamId) || db.users.some(item => item.teamId === teamId))) throw new Error('Участник команды уже привязан к другому аккаунту или не найден.');
        const created = { id: nextId(db.users), username, email, displayName, password, role, teamId, active: true, createdAt: new Date().toISOString() };
        db.users.push(created);
        saveDb();
        return { message: 'Учётная запись создана.' };
    }

    const userMatch = route.match(/^\/admin\/users\/(\d+)\/(password|active)$/);
    if (userMatch && method === 'PATCH') {
        requireRoles(['admin']);
        const user = db.users.find(item => item.id === Number(userMatch[1]));
        if (!user) throw new Error('Пользователь не найден.');
        if (userMatch[2] === 'password') {
            if (String(body.password || '').length < 8) throw new Error('Пароль должен содержать не менее 8 символов.');
            user.password = String(body.password);
        } else {
            user.active = Boolean(body.active);
            if (!user.active && localStorage.getItem(SESSION_KEY) === user.username) localStorage.removeItem(SESSION_KEY);
        }
        saveDb();
        return { message: 'Изменения сохранены.' };
    }

    if (route === '/screenshots' && method === 'GET') {
        const screenshots = [];
        for (const item of db.screenshots) {
            screenshots.push({ ...item, image: await mediaGet(item.id) });
        }
        return { screenshots };
    }
    if (route === '/screenshots' && method === 'POST') {
        requireRoles(['admin']);
        if (!body.dataUrl || !String(body.dataUrl).startsWith('data:image/')) throw new Error('Выберите изображение PNG, JPG или WebP.');
        const item = { id: nextId(db.screenshots), title: String(body.title || '').trim(), caption: String(body.caption || '').trim(), createdAt: new Date().toISOString() };
        if (!item.title || !item.caption) throw new Error('Заполните название и подпись скриншота.');
        await mediaPut(item.id, body.dataUrl);
        db.screenshots.push(item);
        saveDb();
        return { message: 'Скриншот добавлен.' };
    }
    const screenshotMatch = route.match(/^\/screenshots\/(\d+)$/);
    if (screenshotMatch && method === 'DELETE') {
        requireRoles(['admin']);
        db.screenshots = db.screenshots.filter(item => item.id !== Number(screenshotMatch[1]));
        await mediaDelete(Number(screenshotMatch[1]));
        saveDb();
        return { message: 'Скриншот удалён.' };
    }

    throw new Error('Действие не найдено. Обновите страницу и попробуйте ещё раз.');
}

function openMediaDb() {
    return new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) return reject(new Error('Браузер не поддерживает локальное хранилище изображений.'));
        const request = indexedDB.open(MEDIA_DB, 1);
        request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains(MEDIA_STORE)) database.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('Не удалось открыть хранилище изображений.'));
    });
}

async function mediaOperation(mode, value, id) {
    const database = await openMediaDb();
    return new Promise((resolve, reject) => {
        const transaction = database.transaction(MEDIA_STORE, mode === 'get' ? 'readonly' : 'readwrite');
        const store = transaction.objectStore(MEDIA_STORE);
        let request;
        if (mode === 'put') request = store.put({ id, data: value });
        else if (mode === 'get') request = store.get(id);
        else request = store.delete(id);
        request.onsuccess = () => resolve(mode === 'get' ? request.result?.data || null : true);
        request.onerror = () => reject(request.error || new Error('Ошибка локального хранилища изображений.'));
        transaction.oncomplete = () => database.close();
        transaction.onerror = () => { database.close(); reject(transaction.error); };
    });
}

const mediaPut = (id, data) => mediaOperation('put', data, id);
const mediaGet = id => mediaOperation('get', null, id);
const mediaDelete = id => mediaOperation('delete', null, id);

function showToast(message) {
    const messageElement = $('#toast-message');
    if (!messageElement) return;
    messageElement.textContent = message;
    if (window.bootstrap?.Toast) {
        toastInstance ||= bootstrap.Toast.getOrCreateInstance($('#app-toast'), { delay: 3500 });
        toastInstance.show();
    } else {
        window.alert(message);
    }
}

function showFormError(targetId, message) {
    const target = document.getElementById(targetId);
    if (!target) return;
    target.textContent = message;
    target.classList.remove('d-none');
}

function clearFormError(targetId) {
    const target = document.getElementById(targetId);
    if (!target) return;
    target.textContent = '';
    target.classList.add('d-none');
}

function setAdminVisibility(role) {
    const isAdmin = role === 'admin';
    const canManageContent = isAdmin || role === 'member';
    $$('.content-manager-only').forEach(element => element.classList.toggle('d-none', !canManageContent));
    $$('.admin-only').forEach(element => element.classList.toggle('d-none', !isAdmin));
    $('#admin-panel')?.classList.toggle('d-none', !canManageContent);
    $('#admin-analytics')?.classList.toggle('d-none', !isAdmin);
    if (!isAdmin) {
        $('#admin-tab-accounts')?.classList.add('d-none');
        $('#admin-tab-screens')?.classList.add('d-none');
        $('#admin-tab-content')?.classList.remove('d-none');
        $$('.admin-tab').forEach(button => button.classList.toggle('active', button.dataset.adminTab === 'content'));
    }
    const title = $('#admin-panel-title');
    const description = $('#admin-panel-description');
    if (title) title.textContent = isAdmin ? 'Управление проектом' : 'Добавление материалов';
    if (description) description.textContent = isAdmin
        ? 'Управление блогом, модулями, аккаунтами и скриншотами.'
        : 'Участники команды могут добавлять записи блога и функциональные модули.';
    if (role === 'member' && currentUser) {
        const roleInput = $('#blog-role');
        const authorsInput = $('#blog-authors');
        if (roleInput) { roleInput.value = currentUser.projectRole || 'Участник команды'; roleInput.readOnly = true; }
        if (authorsInput) { authorsInput.value = currentUser.displayName; authorsInput.readOnly = true; }
    } else if (isAdmin) {
        const roleInput = $('#blog-role');
        const authorsInput = $('#blog-authors');
        if (roleInput) roleInput.readOnly = false;
        if (authorsInput) authorsInput.readOnly = false;
    }
}

function setWorkspace(user) {
    const guestView = $('#guest-view');
    const userView = $('#user-view');
    if (!user) {
        guestView?.classList.remove('d-none');
        userView?.classList.add('d-none');
        $('#auth-button-label').textContent = 'Войти';
        $('#open-auth-button').setAttribute('data-bs-target', '#authModal');
        return;
    }
    guestView?.classList.add('d-none');
    userView?.classList.remove('d-none');
    $('#auth-button-label').textContent = user.displayName;
    $('#welcome-name').textContent = user.displayName;
    $('#profile-username').textContent = user.username;
    $('#profile-role').textContent = roleLabel(user.role);
    $('#profile-group').textContent = user.groupName || (user.role === 'admin' ? 'Управление проектом' : 'Не указана');
    $('#user-role-label').textContent = roleLabel(user.role);
    $('#profile-name-input').value = user.displayName;
    $('#user-subtitle').textContent = user.role === 'member'
        ? `${user.projectRole || 'Участник команды'} · ${user.groupName || 'группа не указана'}`
        : user.role === 'admin' ? 'Доступно управление проектом и учётными записями.' : 'Доступны личный профиль и общие материалы проекта.';
}

function updateAuthModal(user) {
    const authForms = $('#auth-forms');
    const loggedView = $('#auth-logged-view');
    if (user) {
        authForms.classList.add('d-none');
        loggedView.classList.remove('d-none');
        $('#auth-logged-name').textContent = `${user.displayName} · ${roleLabel(user.role)}`;
    } else {
        authForms.classList.remove('d-none');
        loggedView.classList.add('d-none');
    }
}

function setCurrentUser(user) {
    currentUser = user;
    setWorkspace(user);
    setAdminVisibility(user?.role || null);
    updateAuthModal(user);
    if (user?.role === 'admin') {
        loadAdminAnalytics().catch(error => showToast(error.message));
        loadAdminUsers().catch(() => {});
        renderAdminContentList();
    }
}

async function loadSession() {
    const result = await api('/session');
    setCurrentUser(result.user);
}

async function loadStats() {
    const stats = await api('/stats');
    $('#stat-team').textContent = stats.team;
    $('#stat-users').textContent = stats.users;
    $('#stat-posts').textContent = stats.posts;
    $('#stat-modules').textContent = stats.modules;
    $('#analytics-team').textContent = stats.team;
    $('#analytics-users').textContent = stats.users;
    $('#analytics-posts').textContent = stats.posts;
    $('#analytics-modules').textContent = stats.modules;
}

async function loadTeam() {
    const result = await api('/team');
    teamCache = result.team;
    renderTeam();
}

function renderTeam() {
    const container = $('#team-container');
    if (!container) return;
    container.innerHTML = teamCache.map(member => {
        const avatar = member.photo
            ? `<div class="avatar-badge"><img src="${escapeHtml(member.photo)}" alt="Фото: ${escapeHtml(member.name)}" onerror="this.parentElement.textContent='${escapeHtml(initials(member.name))}'"></div>`
            : `<div class="avatar-badge">${escapeHtml(initials(member.name))}</div>`;
        return `<div class="col-md-6 col-lg-4"><article class="team-card">${avatar}<div class="min-w-0"><div class="team-name">${escapeHtml(member.name)}</div><div class="team-role">${escapeHtml(member.role)}</div><div class="team-group">${escapeHtml(member.group)}</div></div></article></div>`;
    }).join('');
    $('#stat-team').textContent = teamCache.length;
    $('#analytics-team').textContent = teamCache.length;
    fillTeamSelect();
}

function fillTeamSelect() {
    const select = $('#new-user-team');
    if (!select) return;
    const assigned = new Set((window.adminUsersCache || []).filter(user => user.teamName).map(user => user.teamName));
    select.innerHTML = '<option value="">Выберите участника команды</option>' + teamCache.map(member => {
        const disabled = assigned.has(member.name) ? 'disabled' : '';
        return `<option value="${member.id}" ${disabled}>${escapeHtml(member.name)} - ${escapeHtml(member.group)}</option>`;
    }).join('');
}

async function loadBlog() {
    const result = await api('/blog');
    blogCache = result.posts;
    renderBlog();
    renderAdminContentList();
}

function renderBlog() {
    const container = $('#blog-container');
    if (!container) return;
    const isAdmin = currentUser?.role === 'admin';
    if (!blogCache.length) {
        container.innerHTML = '<div class="empty-state"><i class="bi bi-journal-text"></i>Пока нет опубликованных записей.</div>';
        return;
    }
    container.innerHTML = blogCache.map(post => `
        <article class="blog-item">
            <div class="blog-meta"><span><i class="bi bi-calendar3 me-1"></i>${escapeHtml(post.date)}</span><span class="blog-role">${escapeHtml(post.role)}</span></div>
            <h3>${escapeHtml(post.title)}</h3>
            <div class="blog-authors">${escapeHtml(post.authors)}</div>
            <p>${escapeHtml(post.text)}</p>
            ${isAdmin ? `<div class="admin-inline-actions"><button class="icon-action" data-blog-edit="${post.id}"><i class="bi bi-pencil me-1"></i>Изменить</button><button class="icon-action danger" data-blog-delete="${post.id}"><i class="bi bi-trash me-1"></i>Удалить</button></div>` : ''}
        </article>`).join('');
}

async function loadModules() {
    const result = await api('/modules');
    modulesCache = result.modules;
    renderModules();
    renderAdminContentList();
}

function statusClass(key) {
    return key === 'done' ? 'status-success' : key === 'planned' ? 'status-planned' : 'status-warning';
}

function renderModules() {
    const container = $('#modules-container');
    if (!container) return;
    const isAdmin = currentUser?.role === 'admin';
    if (!modulesCache.length) {
        container.innerHTML = '<div class="col-12"><div class="empty-state">Функциональные модули пока не добавлены.</div></div>';
        return;
    }
    container.innerHTML = modulesCache.map(module => `
        <div class="col-lg-6"><article class="module-card">
            <div class="module-top"><div><div class="module-number">${escapeHtml(module.number)}</div><h3>${escapeHtml(module.title)}</h3></div><span class="status-pill ${statusClass(module.statusKey)}">${escapeHtml(module.status)}</span></div>
            <p>${escapeHtml(module.description)}</p>
            <ul class="module-features">${module.features.map(feature => `<li><i class="bi bi-check2-circle"></i><span>${escapeHtml(feature)}</span></li>`).join('')}</ul>
            ${isAdmin ? `<div class="admin-inline-actions"><button class="icon-action" data-module-edit="${module.id}"><i class="bi bi-pencil me-1"></i>Изменить</button><button class="icon-action danger" data-module-delete="${module.id}"><i class="bi bi-trash me-1"></i>Удалить</button></div>` : ''}
        </article></div>`).join('');
}

async function loadScreenshots() {
    const result = await api('/screenshots');
    screenshotCache = result.screenshots;
    renderScreenshots();
}

function renderScreenshots() {
    const container = $('#screenshots-container');
    if (!container) return;
    if (!screenshotCache.length) {
        container.innerHTML = '<div class="col-12"><div class="empty-state"><i class="bi bi-images"></i>Скриншоты интерфейса и этапов разработки пока не добавлены. Администратор может загрузить материалы после входа.</div></div>';
    } else {
        container.innerHTML = screenshotCache.map(item => `
            <div class="col-md-6 col-lg-4"><article class="screenshot-card"><div class="screenshot-image-wrap"><a href="${escapeHtml(item.image || '')}" target="_blank" rel="noopener"><img loading="lazy" src="${escapeHtml(item.image || '')}" alt="${escapeHtml(item.title)}"></a></div><div class="screenshot-copy"><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.caption)}</p></div></article></div>`).join('');
    }
    const adminList = $('#admin-screens-list');
    if (adminList) {
        adminList.innerHTML = screenshotCache.length ? screenshotCache.map(item => `
            <div class="admin-content-row"><div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.caption)}</small></div><button class="icon-action danger" data-screenshot-delete="${item.id}" title="Удалить"><i class="bi bi-trash"></i></button></div>`).join('') : '<p class="text-secondary small mb-0">Загруженных скриншотов пока нет.</p>';
    }
}

async function loadAdminAnalytics() {
    const data = await api('/admin/analytics');
    renderBarChart('#role-chart', data.roles.map(item => ({ label: roleLabel(item.role), count: item.count })));
    renderBarChart('#registration-chart', data.registrations.map(item => ({ label: item.month, count: item.count })));
    $('#analytics-extra').textContent = `Успешные входы за последние 7 дней: ${data.lastWeekLogins}. Отключённые аккаунты: ${data.inactiveAccounts}.`;
}

function renderBarChart(selector, values) {
    const container = $(selector);
    if (!container) return;
    if (!values.length) {
        container.innerHTML = '<div class="empty-state">Пока недостаточно данных.</div>';
        return;
    }
    const max = Math.max(...values.map(item => item.count), 1);
    container.innerHTML = values.map(item => `
        <div class="bar-row"><span>${escapeHtml(item.label)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.max(3, item.count / max * 100)}%"></div></div><span class="bar-count">${item.count}</span></div>`).join('');
}

async function loadAdminUsers() {
    if (currentUser?.role !== 'admin') return;
    const result = await api('/admin/users');
    window.adminUsersCache = result.users;
    fillTeamSelect();
    const container = $('#users-table-wrap');
    if (!container) return;
    container.innerHTML = `<table class="table table-sm align-middle"><thead><tr><th>Пользователь</th><th>Роль</th><th>Состояние</th><th>Действия</th></tr></thead><tbody>${result.users.map(user => `
        <tr><td><strong>${escapeHtml(user.displayName)}</strong><br><span class="text-secondary">@${escapeHtml(user.username)}</span><br><span class="text-secondary">${escapeHtml(user.teamName || user.email || '')}</span></td>
        <td>${escapeHtml(user.roleLabel)}</td>
        <td><span class="account-status ${user.active ? '' : 'off'}">${user.active ? 'Активен' : 'Отключён'}</span></td>
        <td><div class="d-flex flex-wrap gap-1"><button class="icon-action" data-user-password="${user.id}" title="Сменить пароль"><i class="bi bi-key"></i></button>${user.role !== 'admin' ? `<button class="icon-action" data-user-active="${user.id}" data-active="${user.active ? '1' : '0'}" title="${user.active ? 'Отключить' : 'Включить'}"><i class="bi bi-${user.active ? 'pause-circle' : 'play-circle'}"></i></button>` : ''}</div></td></tr>`).join('')}</tbody></table>`;
}

function renderAdminContentList() {
    const container = $('#admin-content-list');
    if (!container || currentUser?.role !== 'admin') return;
    const posts = blogCache.slice(0, 4).map(post => `<div class="admin-content-row"><div><strong>${escapeHtml(post.title)}</strong><small>Запись блога · ${escapeHtml(post.date)}</small></div><div class="d-flex gap-1"><button class="icon-action" data-blog-edit="${post.id}"><i class="bi bi-pencil"></i></button><button class="icon-action danger" data-blog-delete="${post.id}"><i class="bi bi-trash"></i></button></div></div>`);
    const modules = modulesCache.slice(0, 4).map(module => `<div class="admin-content-row"><div><strong>${escapeHtml(module.title)}</strong><small>${escapeHtml(module.number)} · ${escapeHtml(module.status)}</small></div><div class="d-flex gap-1"><button class="icon-action" data-module-edit="${module.id}"><i class="bi bi-pencil"></i></button><button class="icon-action danger" data-module-delete="${module.id}"><i class="bi bi-trash"></i></button></div></div>`);
    container.innerHTML = [...posts, ...modules].join('') || '<p class="text-secondary mb-0">Материалов пока нет.</p>';
}

function switchAuthMode(mode) {
    const login = mode === 'login';
    $('#login-form').classList.toggle('d-none', !login);
    $('#register-form').classList.toggle('d-none', login);
    $$('[data-auth-mode]').forEach(button => button.classList.toggle('active', button.dataset.authMode === mode));
    clearFormError('login-error');
    clearFormError('register-error');
}

async function handleLogin(event) {
    event.preventDefault();
    clearFormError('login-error');
    const submit = $('#login-form button[type="submit"]');
    submit.disabled = true;
    try {
        const result = await api('/auth/login', { method: 'POST', body: { login: $('#login-input').value.trim(), password: $('#password-input').value } });
        setCurrentUser(result.user);
        await Promise.all([loadStats(), loadBlog(), loadModules()]);
        $('#login-form').reset();
        showToast(`Добро пожаловать, ${result.user.displayName}!`);
    } catch (error) {
        showFormError('login-error', error.message);
    } finally {
        submit.disabled = false;
    }
}

async function handleRegister(event) {
    event.preventDefault();
    clearFormError('register-error');
    const submit = $('#register-form button[type="submit"]');
    submit.disabled = true;
    try {
        const result = await api('/auth/register', {
            method: 'POST',
            body: {
                displayName: $('#register-name').value.trim(), username: $('#register-username').value.trim(),
                email: $('#register-email').value.trim(), password: $('#register-password').value,
                passwordRepeat: $('#register-password-repeat').value
            }
        });
        setCurrentUser(result.user);
        await loadStats();
        $('#register-form').reset();
        showToast(result.message);
    } catch (error) {
        showFormError('register-error', error.message);
    } finally {
        submit.disabled = false;
    }
}

async function logout() {
    await api('/auth/logout', { method: 'POST' });
    setCurrentUser(null);
    await loadStats();
    updateAuthModal(null);
    $('#login-input').value = '';
    $('#password-input').value = '';
    showToast('Вы вышли из аккаунта.');
}

async function handleProfileSave(event) {
    event.preventDefault();
    try {
        const result = await api('/auth/profile', { method: 'PATCH', body: { displayName: $('#profile-name-input').value.trim() } });
        setCurrentUser(result.user);
        showToast(result.message);
    } catch (error) { showToast(error.message); }
}

async function handlePasswordChange(event) {
    event.preventDefault();
    try {
        const result = await api('/auth/password', {
            method: 'PATCH', body: { currentPassword: $('#current-password').value, newPassword: $('#new-password').value, passwordRepeat: $('#repeat-password').value }
        });
        $('#password-form').reset();
        showToast(result.message);
    } catch (error) { showToast(error.message); }
}

async function handleAddBlog(event) {
    event.preventDefault();
    try {
        const result = await api('/blog', {
            method: 'POST', body: {
                date: $('#blog-date').value.trim(), role: $('#blog-role').value.trim(), title: $('#blog-title').value.trim(),
                authors: $('#blog-authors').value.trim(), text: $('#blog-text').value.trim()
            }
        });
        $('#add-blog-form').reset();
        if (currentUser?.role === 'member') {
            $('#blog-role').value = currentUser.projectRole || 'Участник команды';
            $('#blog-authors').value = currentUser.displayName;
        }
        await Promise.all([loadBlog(), loadStats()]);
        showToast(result.message);
    } catch (error) { showToast(error.message); }
}

async function handleAddModule(event) {
    event.preventDefault();
    try {
        const features = $('#mod-features').value.split(/[\n;]+/).map(item => item.trim()).filter(Boolean);
        const result = await api('/modules', {
            method: 'POST', body: { title: $('#mod-title').value.trim(), description: $('#mod-desc').value.trim(), status: $('#mod-status').value, features }
        });
        $('#add-module-form').reset();
        await Promise.all([loadModules(), loadStats()]);
        showToast(result.message);
    } catch (error) { showToast(error.message); }
}

async function editBlogPost(id) {
    const post = blogCache.find(item => item.id === id);
    if (!post) return;
    const title = window.prompt('Заголовок записи:', post.title);
    if (title === null) return;
    const text = window.prompt('Описание работы:', post.text);
    if (text === null) return;
    try {
        await api(`/blog/${id}`, { method: 'PUT', body: { date: post.date, role: post.role, title: title.trim(), authors: post.authors, text: text.trim() } });
        await loadBlog();
        showToast('Запись обновлена.');
    } catch (error) { showToast(error.message); }
}

async function deleteBlogPost(id) {
    if (!window.confirm('Удалить эту запись из блога?')) return;
    try {
        const result = await api(`/blog/${id}`, { method: 'DELETE' });
        await Promise.all([loadBlog(), loadStats()]);
        showToast(result.message);
    } catch (error) { showToast(error.message); }
}

async function editModule(id) {
    const module = modulesCache.find(item => item.id === id);
    if (!module) return;
    const title = window.prompt('Название модуля:', module.title);
    if (title === null) return;
    const description = window.prompt('Описание модуля:', module.description);
    if (description === null) return;
    const status = window.prompt('Статус модуля:', module.status);
    if (status === null) return;
    const featuresRaw = window.prompt('Функции (разделяйте точкой с запятой):', module.features.join('; '));
    if (featuresRaw === null) return;
    try {
        await api(`/modules/${id}`, { method: 'PUT', body: { title: title.trim(), description: description.trim(), status: status.trim(), features: featuresRaw.split(';').map(item => item.trim()).filter(Boolean) } });
        await loadModules();
        showToast('Модуль обновлён.');
    } catch (error) { showToast(error.message); }
}

async function deleteModule(id) {
    if (!window.confirm('Удалить этот функциональный модуль?')) return;
    try {
        const result = await api(`/modules/${id}`, { method: 'DELETE' });
        await Promise.all([loadModules(), loadStats()]);
        showToast(result.message);
    } catch (error) { showToast(error.message); }
}

async function handleCreateUser(event) {
    event.preventDefault();
    const role = $('#new-user-role').value;
    try {
        const result = await api('/admin/users', {
            method: 'POST', body: {
                displayName: $('#new-user-name').value.trim(), username: $('#new-user-login').value.trim(),
                email: $('#new-user-email').value.trim(), password: $('#new-user-password').value,
                role, teamId: role === 'member' ? Number($('#new-user-team').value) : null
            }
        });
        $('#create-user-form').reset();
        $('#new-user-team-wrap').classList.add('d-none');
        await Promise.all([loadAdminUsers(), loadStats(), loadAdminAnalytics()]);
        showToast(result.message);
    } catch (error) { showToast(error.message); }
}

async function handleUploadScreenshot(event) {
    event.preventDefault();
    const file = $('#screenshot-file').files[0];
    if (!file) return showToast('Выберите изображение.');
    if (file.size > 5 * 1024 * 1024) return showToast('Размер изображения не должен превышать 5 МБ.');
    const reader = new FileReader();
    reader.onload = async () => {
        try {
            const result = await api('/screenshots', {
                method: 'POST', body: { title: $('#screenshot-title').value.trim(), caption: $('#screenshot-caption').value.trim(), dataUrl: reader.result }
            });
            $('#upload-screenshot-form').reset();
            await Promise.all([loadScreenshots(), loadStats()]);
            showToast(result.message);
        } catch (error) { showToast(error.message); }
    };
    reader.onerror = () => showToast('Не удалось прочитать файл изображения.');
    reader.readAsDataURL(file);
}

async function handleAdminClick(event) {
    const target = event.target.closest('[data-blog-edit], [data-blog-delete], [data-module-edit], [data-module-delete], [data-user-password], [data-user-active], [data-screenshot-delete]');
    if (!target) return;
    if (target.dataset.blogEdit) return editBlogPost(Number(target.dataset.blogEdit));
    if (target.dataset.blogDelete) return deleteBlogPost(Number(target.dataset.blogDelete));
    if (target.dataset.moduleEdit) return editModule(Number(target.dataset.moduleEdit));
    if (target.dataset.moduleDelete) return deleteModule(Number(target.dataset.moduleDelete));
    if (target.dataset.userPassword) {
        const password = window.prompt('Введите новый временный пароль (не менее 8 символов):');
        if (password === null) return;
        try {
            const result = await api(`/admin/users/${target.dataset.userPassword}/password`, { method: 'PATCH', body: { password } });
            showToast(result.message);
        } catch (error) { showToast(error.message); }
    }
    if (target.dataset.userActive) {
        const active = target.dataset.active !== '1';
        try {
            const result = await api(`/admin/users/${target.dataset.userActive}/active`, { method: 'PATCH', body: { active } });
            await Promise.all([loadAdminUsers(), loadStats(), loadAdminAnalytics()]);
            showToast(result.message);
        } catch (error) { showToast(error.message); }
    }
    if (target.dataset.screenshotDelete) {
        if (!window.confirm('Удалить скриншот?')) return;
        try {
            const result = await api(`/screenshots/${target.dataset.screenshotDelete}`, { method: 'DELETE' });
            await Promise.all([loadScreenshots(), loadStats()]);
            showToast(result.message);
        } catch (error) { showToast(error.message); }
    }
}

function setupAdminTabs() {
    $$('.admin-tab').forEach(button => {
        button.addEventListener('click', () => {
            if (button.classList.contains('d-none')) return;
            $$('.admin-tab').forEach(item => item.classList.toggle('active', item === button));
            $$('.admin-tab-panel').forEach(panel => panel.classList.add('d-none'));
            $(`#admin-tab-${button.dataset.adminTab}`).classList.remove('d-none');
            if (button.dataset.adminTab === 'accounts') loadAdminUsers().catch(error => showToast(error.message));
            if (button.dataset.adminTab === 'screens') loadScreenshots().catch(error => showToast(error.message));
        });
    });
}

function bindEvents() {
    $('#login-form').addEventListener('submit', handleLogin);
    $('#register-form').addEventListener('submit', handleRegister);
    $('#logout-button').addEventListener('click', logout);
    $('#auth-logout-button').addEventListener('click', async () => { await logout(); switchAuthMode('login'); });
    $('#profile-form').addEventListener('submit', handleProfileSave);
    $('#password-form').addEventListener('submit', handlePasswordChange);
    $('#add-blog-form').addEventListener('submit', handleAddBlog);
    $('#add-module-form').addEventListener('submit', handleAddModule);
    $('#create-user-form').addEventListener('submit', handleCreateUser);
    $('#upload-screenshot-form').addEventListener('submit', handleUploadScreenshot);
    $('#refresh-users').addEventListener('click', () => loadAdminUsers().catch(error => showToast(error.message)));
    $('#new-user-role').addEventListener('change', event => $('#new-user-team-wrap').classList.toggle('d-none', event.target.value !== 'member'));
    $('#auth-forms').addEventListener('click', event => {
        const button = event.target.closest('[data-auth-mode]');
        if (button) switchAuthMode(button.dataset.authMode);
    });
    $('#admin-panel').addEventListener('click', handleAdminClick);
    $('#blog-container').addEventListener('click', handleAdminClick);
    $('#modules-container').addEventListener('click', handleAdminClick);
    $('#admin-content-list').addEventListener('click', handleAdminClick);
    $('#admin-screens-list').addEventListener('click', handleAdminClick);
    $('#open-auth-button').addEventListener('click', () => { if (currentUser) updateAuthModal(currentUser); });
    $('#authModal').addEventListener('hidden.bs.modal', () => { if (!currentUser) switchAuthMode('login'); });
    setupAdminTabs();
}

async function init() {
    bindEvents();
    try {
        getDb();
        await loadSession();
        await Promise.all([loadStats(), loadTeam(), loadBlog(), loadModules(), loadScreenshots()]);
        if (currentUser?.role === 'admin') {
            await Promise.all([loadAdminAnalytics(), loadAdminUsers()]);
            renderAdminContentList();
        }
    } catch (error) {
        console.error('Не удалось загрузить локальные данные PiN:', error);
        showToast(error.message);
    }
}

window.addEventListener('storage', event => {
    if (event.key === DB_KEY) {
        localDb = null;
        Promise.all([loadStats(), loadTeam(), loadBlog(), loadModules(), loadScreenshots()]).catch(error => showToast(error.message));
    }
    if (event.key === SESSION_KEY) loadSession().catch(error => showToast(error.message));
});

document.addEventListener('DOMContentLoaded', init);
