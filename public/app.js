'use strict';

const API = '/api';
let currentUser = null;
let teamCache = [];
let modulesCache = [];
let blogCache = [];
let screenshotCache = [];
let toastInstance = null;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

function escapeHtml(value = '') {
    return String(value).replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
}

async function api(url, options = {}) {
    const headers = { ...(options.headers || {}) };
    let body = options.body;
    if (body && typeof body === 'object' && !(body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(body);
    }
    const response = await fetch(`${API}${url}`, {
        ...options,
        body,
        headers,
        credentials: 'same-origin'
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        const error = new Error(payload.message || `Ошибка запроса (${response.status}).`);
        error.status = response.status;
        error.code = payload.error;
        throw error;
    }
    return payload;
}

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

function initials(name = '') {
    return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || 'Pi';
}

function roleLabel(role) {
    return ({ admin: 'Администратор', member: 'Участник команды', user: 'Пользователь' })[role] || 'Гость';
}

function formatDate(value = '') {
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return value;
    return `${match[3]}.${match[2]}.${match[1]}`;
}

function setAccessVisibility(user) {
    const role = user?.role || 'guest';
    const isAdmin = role === 'admin';
    const canAddMaterials = isAdmin || role === 'member';

    $$('.admin-only').forEach(element => {
        element.classList.toggle('d-none', !isAdmin);
        element.hidden = !isAdmin;
    });

    const adminPanel = $('#admin-panel');
    const adminAnalytics = $('#admin-analytics');
    const contributorPanel = $('#contributor-panel');
    const contributeLink = $('#contribute-nav-link');

    if (adminPanel) {
        adminPanel.classList.toggle('d-none', !isAdmin);
        adminPanel.hidden = !isAdmin;
    }
    if (adminAnalytics) {
        adminAnalytics.classList.toggle('d-none', !isAdmin);
        adminAnalytics.hidden = !isAdmin;
    }
    if (contributorPanel) {
        contributorPanel.classList.toggle('d-none', !canAddMaterials);
        contributorPanel.hidden = !canAddMaterials;
        contributorPanel.setAttribute('aria-hidden', String(!canAddMaterials));
    }
    if (contributeLink) {
        contributeLink.classList.toggle('d-none', !canAddMaterials);
        contributeLink.hidden = !canAddMaterials;
        contributeLink.href = '#contributor-panel';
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
    if (user.role === 'member') {
        $('#user-subtitle').textContent = `${user.projectRole || 'Участник команды'} · ${user.groupName || 'группа не указана'}. Можно добавлять записи в блог и модули.`;
    } else if (user.role === 'admin') {
        $('#user-subtitle').textContent = 'Управление сайтом и аккаунтами.';
    } else {
        $('#user-subtitle').textContent = 'Доступны личный кабинет и материалы проекта.';
    }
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
    setAccessVisibility(user);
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
        container.innerHTML = '<div class="col-12"><div class="empty-state"><i class="bi bi-images"></i>Скриншоты интерфейса и этапов разработки пока не загружены. Администратор может добавить реальные материалы через панель управления.</div></div>';
    } else {
        container.innerHTML = screenshotCache.map(item => `
            <div class="col-md-6 col-lg-4"><article class="screenshot-card"><div class="screenshot-image-wrap"><a href="${escapeHtml(item.image)}" target="_blank" rel="noopener"><img loading="lazy" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}"></a></div><div class="screenshot-copy"><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.caption)}</p></div></article></div>`).join('');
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
        const result = await api('/auth/login', {
            method: 'POST',
            body: { login: $('#login-input').value.trim(), password: $('#password-input').value }
        });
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
                displayName: $('#register-name').value.trim(),
                username: $('#register-username').value.trim(),
                email: $('#register-email').value.trim(),
                password: $('#register-password').value,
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
    try {
        await api('/auth/logout', { method: 'POST' });
        setCurrentUser(null);
        await loadStats();
        updateAuthModal(null);
        $('#login-input').value = '';
        $('#password-input').value = '';
        showToast('Вы вышли из аккаунта.');
    } catch (error) {
        showToast(error.message);
    }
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
            method: 'PATCH',
            body: {
                currentPassword: $('#current-password').value,
                newPassword: $('#new-password').value,
                passwordRepeat: $('#repeat-password').value
            }
        });
        $('#password-form').reset();
        showToast(result.message);
    } catch (error) { showToast(error.message); }
}

async function handleAddBlog(event) {
    event.preventDefault();
    try {
        const result = await api('/blog', {
            method: 'POST',
            body: {
                date: $('#blog-date').value.trim(),
                title: $('#blog-title').value.trim(),
                text: $('#blog-text').value.trim()
            }
        });
        $('#add-blog-form').reset();
        await Promise.all([loadBlog(), loadStats()]);
        showToast(result.message);
    } catch (error) { showToast(error.message); }
}

async function handleAddModule(event) {
    event.preventDefault();
    try {
        const features = $('#mod-features').value.split(/[\n;]+/).map(item => item.trim()).filter(Boolean);
        const result = await api('/modules', {
            method: 'POST',
            body: { title: $('#mod-title').value.trim(), description: $('#mod-desc').value.trim(), status: $('#mod-status').value, features }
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
            method: 'POST',
            body: {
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
                method: 'POST',
                body: { title: $('#screenshot-title').value.trim(), caption: $('#screenshot-caption').value.trim(), dataUrl: reader.result }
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
    $('#auth-logout-button').addEventListener('click', async () => {
        await logout();
        switchAuthMode('login');
    });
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
    $('#open-auth-button').addEventListener('click', () => {
        if (currentUser) updateAuthModal(currentUser);
    });
    $('#authModal').addEventListener('hidden.bs.modal', () => {
        if (!currentUser) switchAuthMode('login');
    });
    setupAdminTabs();
}

async function init() {
    bindEvents();
    try {
        await loadSession();
        await Promise.all([loadStats(), loadTeam(), loadBlog(), loadModules(), loadScreenshots()]);
        if (currentUser?.role === 'admin') {
            await Promise.all([loadAdminAnalytics(), loadAdminUsers()]);
            renderAdminContentList();
        }
    } catch (error) {
        console.error('Не удалось загрузить данные PiN:', error);
        showToast(`Не удалось загрузить данные: ${error.message}`);
    }
}

document.addEventListener('DOMContentLoaded', init);
