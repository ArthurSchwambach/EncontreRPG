// Importações do Firebase SDK
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { 
    getAuth, 
    onAuthStateChanged, 
    GoogleAuthProvider, 
    signInWithPopup, 
    signOut 
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { 
    getFirestore,
    collection,
    addDoc,
    doc,
    updateDoc,
    deleteDoc,
    serverTimestamp,
    query,
    orderBy,
    limit,
    startAfter,
    getDocs,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";


// --- CONFIGURAÇÃO E DADOS ---
const firebaseConfig = {
  apiKey: "AIzaSyDA_kyN5Fw89buAZM9mYl5yHnkGT2rI9nU",
  authDomain: "encontrerpg.firebaseapp.com",
  projectId: "encontrerpg",
  storageBucket: "encontrerpg.firebasestorage.app",
  messagingSenderId: "453668844699",
  appId: "1:453668844699:web:7e1f61d49bceef8bf5023e"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const ADMIN_UIDS = ['Hy6p8d61dpTkfckF3tNWcetiuOR2'];

const ALL_TAGS = [
    "Medieval", "Futurista", "Terror", "Fantasia Sombria", "Investigação", 
    "Sci-Fi", "Cyberpunk", "Anime", "Policial", "Noir", "Aventura", 
    "Futuro Distópico", "Steampunk", "Horror", "Investigação Paranormal", "Outros"
];

const POSTS_PER_PAGE = 6;
let lastVisibleDoc = null;
let hasMore = true;
let isLoading = false;
let currentPosts = [];
let currentUserIsAdmin = false;
let reportsUnsubscribe = null;

// --- SELETORES ---
const authContainer = document.getElementById('auth-container');
const adminPanelContainer = document.getElementById('admin-panel-container');
const creationButtons = document.getElementById('creation-buttons');
const tabsContainer = document.querySelector('.tabs-container');
const postsContainer = document.getElementById('posts-container');
const searchInput = document.getElementById('search-input');
const loadMoreContainer = document.getElementById('load-more-container');
const loadMoreBtn = document.getElementById('load-more-btn');

// --- LÓGICA DE AUTENTICAÇÃO E VERIFICAÇÃO DE ADMIN ---
const provider = new GoogleAuthProvider();
const handleSignIn = () => signInWithPopup(auth, provider).catch(e => showNotification("Erro de Login", e.message));
const handleSignOut = () => signOut(auth).catch(e => showNotification("Erro ao Sair", e.message));

onAuthStateChanged(auth, user => {
    authContainer.innerHTML = user 
        ? `<button id="btn-logout" class="btn">Sair</button>`
        : `<button id="btn-login" class="btn btn-primary">Login com Google</button>`;
    
    authContainer.querySelector('button').addEventListener('click', user ? handleSignOut : handleSignIn);
    creationButtons.classList.toggle('hidden', !user);
    
    currentUserIsAdmin = user ? ADMIN_UIDS.includes(user.uid) : false;
    
    if (currentUserIsAdmin) {
        setupAdminPanel();
    } else {
        adminPanelContainer.innerHTML = '';
        if (reportsUnsubscribe) reportsUnsubscribe();
    }
    
    renderPosts(currentPosts);
});

// --- PAINEL DO ADMIN ---
function setupAdminPanel() {
    adminPanelContainer.innerHTML = `
        <button id="admin-btn" class="btn admin-btn">
            <i class="ph ph-shield-warning"></i> Painel do Admin
        </button>
    `;
    document.getElementById('admin-btn').addEventListener('click', () => openModal('admin-modal'));

    const reportsQuery = query(collection(db, "reports"));
    reportsUnsubscribe = onSnapshot(reportsQuery, (snapshot) => {
        const reportsCount = snapshot.size;
        const adminBtn = document.getElementById('admin-btn');
        if (!adminBtn) return;

        const oldBadge = adminBtn.querySelector('.notification-badge');
        if (oldBadge) oldBadge.remove();

        if (reportsCount > 0) {
            const badge = document.createElement('span');
            badge.className = 'notification-badge';
            badge.textContent = reportsCount;
            adminBtn.appendChild(badge);
        }

        const reportsList = document.getElementById('reports-list');
        reportsList.innerHTML = '';
        if (snapshot.empty) {
            reportsList.innerHTML = '<p>Nenhuma denúncia pendente.</p>';
            return;
        }

        snapshot.forEach(doc => {
            const report = { id: doc.id, ...doc.data() };
            const reportItem = document.createElement('div');
            reportItem.className = 'report-item';
            reportItem.innerHTML = `
                <button class="report-item-close-btn" data-report-id="${report.id}" title="Dispensar denúncia">&times;</button>
                <p><strong>Post ID:</strong> ${report.postId}</p>
                <p><strong>Tipo:</strong> ${report.postType}</p>
                <div class="report-actions">
                    <button class="btn btn-primary view-reported-post" data-post-id="${report.postId}">Ver Post</button>
                    <button class="btn resolve-report" data-report-id="${report.id}">Dispensar</button>
                </div>
            `;
            reportsList.appendChild(reportItem);
        });
    });
}

// Lógica de dispensa de denúncia com confirmação (para o botão "Dispensar")
function resolveReport(reportId) {
    showConfirmation("Dispensar Denúncia", "Isso removerá a denúncia da lista, sem excluir o post. Deseja continuar?", async () => {
        try {
            await deleteDoc(doc(db, "reports", reportId));
        } catch (error) {
            showNotification("Erro", "Não foi possível dispensar a denúncia.");
        }
    });
}

// Listener de eventos para a lista de denúncias (Refatorado)
document.getElementById('reports-list').addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;

    const reportId = button.dataset.reportId;
    const reportItem = button.closest('.report-item');

    // Botão para ver o post denunciado
    if (button.classList.contains('view-reported-post')) {
        const postId = button.dataset.postId;
        handleVerMais(postId);
    }
    // Botão "Dispensar", que pede confirmação
    else if (button.classList.contains('resolve-report')) {
        resolveReport(reportId);
    }
    // Botão "X", que remove diretamente com animação
    else if (button.classList.contains('report-item-close-btn')) {
        if (reportItem) {
            // 1. Adiciona a classe para iniciar a animação de fade-out
            reportItem.classList.add('fading-out');
            
            // 2. Espera a animação terminar (350ms) para remover do banco de dados.
            // O listener onSnapshot vai cuidar de remover o elemento do DOM permanentemente.
            setTimeout(() => {
                deleteDoc(doc(db, "reports", reportId)).catch(error => {
                    console.error("Erro ao deletar denúncia:", error);
                    reportItem.classList.remove('fading-out'); // Restaura se der erro
                    showNotification("Erro", "Não foi possível remover a denúncia.");
                });
            }, 350); // Deve ser igual à duração da animação no CSS
        }
    }
});


// --- LÓGICA DOS MODAIS ---

function openModal(modalId) {
    document.getElementById(modalId).classList.remove('hidden');
}
function closeModal(modalId) {
    document.getElementById(modalId).classList.add('hidden');
}

// Agora, só fecha ao clicar no X (ou botões de fechar), não ao clicar fora do modal
document.querySelectorAll('.modal-overlay').forEach(modal => {
    // Removido o fechamento ao clicar fora do modal
    const closeBtn = modal.querySelector('.modal-close-btn, #notification-close-btn, #confirm-cancel-btn');
    if (closeBtn) closeBtn.addEventListener('click', () => modal.classList.add('hidden'));
});

function showNotification(title, message) {
    document.getElementById('notification-title').textContent = title;
    document.getElementById('notification-message').textContent = message;
    openModal('notification-modal');
}

function showConfirmation(title, message, onConfirm) {
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').textContent = message;
    openModal('confirm-modal');
    document.getElementById('confirm-ok-btn').onclick = () => {
        closeModal('confirm-modal');
        onConfirm();
    };
}

// --- LÓGICA DE BUSCA DE DADOS COM PAGINAÇÃO ---
async function fetchPosts(loadMore = false) {
    if (isLoading) return;
    isLoading = true;

    const activeTab = document.querySelector('.tab-button.active')?.dataset.tab || 'mestres';
    const collectionName = activeTab === 'mestres' ? 'mesas' : 'jogadores';
    
    let queryConstraints = [orderBy("createdAt", "desc")];
    
    if (loadMore && lastVisibleDoc) {
        queryConstraints.push(startAfter(lastVisibleDoc));
    } else {
        currentPosts = [];
    }
    
    queryConstraints.push(limit(POSTS_PER_PAGE));
    const q = query(collection(db, collectionName), ...queryConstraints);

    try {
        const documentSnapshots = await getDocs(q);
        lastVisibleDoc = documentSnapshots.docs[documentSnapshots.docs.length - 1];
        hasMore = documentSnapshots.docs.length === POSTS_PER_PAGE;

        const newPosts = [];
        documentSnapshots.forEach((doc) => {
            newPosts.push({ id: doc.id, ...doc.data() });
        });

        if (loadMore) {
            currentPosts = [...currentPosts, ...newPosts];
        } else {
            currentPosts = newPosts;
        }
        
        filterAndRenderPosts();
    } catch (error) {
        console.error("Erro ao buscar posts: ", error);
        showNotification("Erro de Conexão", "Não foi possível carregar os anúncios.");
    } finally {
        isLoading = false;
        loadMoreContainer.classList.toggle('hidden', !hasMore);
    }
}

// --- RENDERIZAÇÃO E FILTRO DE POSTS ---
function renderPosts(postsData) {
    const currentUser = auth.currentUser;
    const DESCRIPTION_LIMIT = 130;
    
    // Se não estiver carregando mais posts, limpa o container
    if (!isLoading || searchInput.value) {
        postsContainer.innerHTML = '';
    }

    if (postsData.length === 0 && !isLoading) {
        postsContainer.innerHTML = `<p class="no-results" style="text-align: center; color: var(--text-secondary); grid-column: 1 / -1;">Nenhum anúncio encontrado.</p>`;
        return;
    }

    postsData.forEach(post => {
        // Evita duplicar posts já existentes
        if (document.querySelector(`.post-card[data-id="${post.id}"]`)) return;

        const postCard = document.createElement('article');
        postCard.className = 'post-card';
        postCard.dataset.id = post.id;
        
        const isOwner = currentUser && currentUser.uid === post.authorId;
        
        let actionsHtml = `<div class="post-actions"><button class="action-btn report" data-id="${post.id}" title="Denunciar"><i class="ph ph-flag"></i></button></div>`;
        if (isOwner) {
            actionsHtml = `<div class="post-actions">
                   <button class="action-btn edit" data-id="${post.id}" title="Editar"><i class="ph ph-pencil-simple"></i></button>
                   <button class="action-btn delete" data-id="${post.id}" title="Excluir"><i class="ph ph-trash"></i></button>
               </div>`;
        } else if (currentUserIsAdmin) {
            actionsHtml = `<div class="post-actions">
                   <button class="action-btn delete" data-id="${post.id}" title="Excluir (Admin)"><i class="ph ph-trash"></i></button>
               </div>`;
        }
        
        const description = post.description || 'Sem descrição.';
        const truncatedDescription = description.length > DESCRIPTION_LIMIT ? `${description.substring(0, DESCRIPTION_LIMIT)}...` : description;
        const adminInfo = currentUserIsAdmin ? `<p class="post-meta admin-info">Email: ${post.authorEmail || 'Não informado'}</p>` : '';

        postCard.innerHTML = `
            <div class="post-header">
                <h3>${post.title || 'Sem Título'}</h3>
                ${actionsHtml}
            </div>
            <p class="post-meta">por ${post.author || 'Autor Desconhecido'}</p>
            ${adminInfo}
            <div class="status-badge ${post.status?.active ? 'active' : ''}">${post.status?.text || ''}</div>
            <div class="tags">
                ${(post.tags || []).map(tag => `<span class="tag">${tag}</span>`).join('')}
                ${post.type === 'Paga' ? `<span class="tag tag-paid">Paga</span>` : ''}
            </div>
            <p class="description-preview">${truncatedDescription}</p>
            <div class="post-footer">
                <button class="btn btn-primary ver-mais" data-id="${post.id}">Ver Mais</button>
            </div>
        `;
        postsContainer.appendChild(postCard);
    });
}

function filterAndRenderPosts() {
    const searchTerm = searchInput.value.toLowerCase();
    
    if (!searchTerm) {
        postsContainer.innerHTML = ''; // Limpa antes de renderizar tudo
        renderPosts(currentPosts);
        loadMoreContainer.classList.toggle('hidden', !hasMore);
        return;
    }

    const filteredPosts = currentPosts.filter(post => {
        const searchableContent = [
            post.title, post.description, post.author, ...(post.tags || [])
        ].join(' ').toLowerCase();
        return searchableContent.includes(searchTerm);
    });
    
    postsContainer.innerHTML = '';
    renderPosts(filteredPosts);
    loadMoreContainer.classList.add('hidden'); // Esconde o botão ao filtrar
}

// --- EVENT LISTENERS ---
searchInput.addEventListener('input', filterAndRenderPosts);

tabsContainer.addEventListener('click', e => {
    const tabButton = e.target.closest('.tab-button');
    if (tabButton && !tabButton.classList.contains('active')) {
        document.querySelector('.tab-button.active').classList.remove('active');
        tabButton.classList.add('active');
        lastVisibleDoc = null;
        hasMore = true;
        postsContainer.innerHTML = ''; // Limpa a tela imediatamente
        fetchPosts();
    }
});

loadMoreBtn.addEventListener('click', () => fetchPosts(true));

postsContainer.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    const postId = button.dataset.id;
    const postType = document.querySelector('.tab-button.active').dataset.tab;
    
    if (button.classList.contains('ver-mais')) handleVerMais(postId);
    if (button.classList.contains('report')) handleReport(postId, postType);
    if (button.classList.contains('delete')) handleDelete(postId, postType);
    if (button.classList.contains('edit')) handleEdit(postId, postType);
});

// --- HANDLERS DAS AÇÕES (CRUD) ---
function findPost(id) { return currentPosts.find(p => p.id === id); }

function handleVerMais(postId) {
    const post = findPost(postId);
    if (!post) return showNotification("Erro", "Post não encontrado. Pode ter sido excluído.");
    const detailsModalContent = document.getElementById('details-modal-content');
    detailsModalContent.innerHTML = `
        <button class="modal-close-btn"><i class="ph ph-x"></i></button>
        <h2>${post.title}</h2>
        <p class="post-meta">por ${post.author}</p>
        <div class="tags">${(post.tags || []).map(tag => `<span class="tag">${tag}</span>`).join('')} ${post.type === 'Paga' ? `<span class="tag tag-paid">Paga</span>` : ''}</div>
        <p class="full-description">${post.description.replace(/\n/g, '<br>')}</p>
        ${post.discord ? `<div class="discord-info"><strong>Contato Discord:</strong> ${post.discord}</div>` : ''}
    `;
    openModal('details-modal');
    detailsModalContent.querySelector('.modal-close-btn').addEventListener('click', () => closeModal('details-modal'));
}

async function handleReport(postId, postType) {
    const user = auth.currentUser;
    if (!user) return showNotification("Ação Requerida", "Você precisa estar logado para denunciar um post.");
    
    showConfirmation("Denunciar Post", "Realmente quer denunciar esse post? A denúncia é anônima e será analisada pela moderação.", async () => {
        const report = {
            postId: postId, postType: postType,
            reporterId: user.uid, reportedAt: serverTimestamp()
        };
        await addDoc(collection(db, "reports"), report);
        showNotification("Denúncia Enviada", "Agradecemos por ajudar a manter a comunidade segura.");
    });
}

async function handleDelete(postId, postType) {
    showConfirmation("Excluir Post", "Tem certeza que deseja excluir este post? Esta ação não pode ser desfeita.", async () => {
        const collectionName = postType === 'mestres' ? 'mesas' : 'jogadores';
        await deleteDoc(doc(db, collectionName, postId));
        
        // Remove o post da lista local e renderiza novamente
        currentPosts = currentPosts.filter(p => p.id !== postId);
        filterAndRenderPosts();
        
        showNotification("Sucesso", "O post foi excluído.");
    });
}

function handleEdit(postId, postType) {
    const post = findPost(postId);
    if (!post) return;
    if (postType === 'mestres') {
        document.getElementById('modal-mesa-title').textContent = "Editar Mesa de RPG";
        document.getElementById('edit-mesa-id').value = post.id;
        document.getElementById('titulo-campanha').value = post.title;
        document.getElementById('discord-mesa').value = post.discord || '';
        document.getElementById('vagas').value = post.status.text.match(/\d+/)?.[0] || 1;
        document.getElementById(`tipo-${(post.type || 'Gratuita').toLowerCase()}`).checked = true;
        
        document.querySelectorAll('#tags-mesa .tag').forEach(t => {
            t.classList.toggle('selected', (post.tags || []).includes(t.dataset.tag));
        });

        document.getElementById('descricao-mesa').value = post.description;
        document.getElementById('status-mesa').checked = post.status.active;
        openModal('modal-mesa');
    } else {
        document.getElementById('modal-jogador-title').textContent = "Editar Anúncio";
        document.getElementById('edit-jogador-id').value = post.id;
        document.getElementById('titulo-anuncio').value = post.title;
        document.getElementById('discord-jogador').value = post.discord || '';
        const experiencia = (post.tags.find(t => ['Iniciante', 'Intermediário', 'Veterano'].includes(t)) || 'iniciante').toLowerCase();
        document.getElementById(`exp-${experiencia}`).checked = true;
        
        document.querySelectorAll('#tags-jogador .tag').forEach(t => {
            t.classList.toggle('selected', (post.tags || []).includes(t.dataset.tag));
        });

        document.getElementById('descricao-jogador').value = post.description;
        document.getElementById('status-jogador').checked = post.status.active;
        openModal('modal-jogador');
    }
}

// --- LÓGICA DOS FORMULÁRIOS ---
async function setupForm(formId, modalId, postType) {
    const form = document.getElementById(formId);
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const user = auth.currentUser;
        if (!user) return showNotification("Aviso", "Você precisa estar logado!");

        const isMestresForm = postType === 'mestres';
        const collectionName = isMestresForm ? 'mesas' : 'jogadores';
        const idField = form.querySelector('input[type=hidden]');
        const editingId = idField.value;
        const selectedTags = Array.from(form.querySelectorAll('.tags.selectable .tag.selected')).map(t => t.dataset.tag);
        if (selectedTags.length === 0) return showNotification("Campo Obrigatório", "Selecione pelo menos um gênero.");

        let postData;
        if (isMestresForm) {
            const vagas = form.querySelector('#vagas').value;
            postData = {
                title: form.querySelector('#titulo-campanha').value, discord: form.querySelector('#discord-mesa').value,
                type: form.querySelector('input[name="tipo-mesa"]:checked').value, tags: selectedTags,
                status: { active: form.querySelector('#status-mesa').checked, text: form.querySelector('#status-mesa').checked ? `${vagas} Vaga(s)` : "Vagas Preenchidas" },
            };
        } else {
            const experiencia = form.querySelector('input[name="experiencia"]:checked').value;
            postData = {
                title: form.querySelector('#titulo-anuncio').value, discord: form.querySelector('#discord-jogador').value,
                tags: [...selectedTags],
                status: { active: form.querySelector('#status-jogador').checked, text: form.querySelector('#status-jogador').checked ? "Procurando Mesa" : "Já encontrei um grupo" },
            };
            // Garante que a tag de experiência não seja duplicada
            if (!postData.tags.includes(experiencia)) {
                postData.tags.unshift(experiencia);
            }
        }
        postData.description = form.querySelector(isMestresForm ? '#descricao-mesa' : '#descricao-jogador').value;

        try {
            if (editingId) {
                const docRef = doc(db, collectionName, editingId);
                await updateDoc(docRef, postData);
            } else {
                await addDoc(collection(db, collectionName), {
                    ...postData,
                    authorId: user.uid,
                    author: user.displayName || "Usuário Anônimo",
                    authorEmail: user.email,
                    createdAt: serverTimestamp()
                });
            }
            
            lastVisibleDoc = null;
            postsContainer.innerHTML = '';
            fetchPosts();
            closeModal(modalId);
            form.reset();
            idField.value = '';
            form.querySelectorAll('.tag.selected').forEach(t => t.classList.remove('selected'));
        } catch (error) {
            console.error("Erro ao salvar post:", error);
            showNotification("Erro", "Não foi possível salvar o anúncio. Tente novamente.");
        }
    });
}
setupForm('form-criar-mesa', 'modal-mesa', 'mestres');
setupForm('form-anunciar-jogador', 'modal-jogador', 'jogadores');

// --- INICIALIZAÇÃO ---
function init() {

    const setupCharCounter = (inputId, counterId, max = null) => {
        const input = document.getElementById(inputId);
        const counter = document.getElementById(counterId);
        if (input && counter) {
            input.addEventListener('input', () => {
                counter.textContent = input.value.length;
                if (max) counter.textContent += ` / ${max}`;
            });
            // Inicializa o contador
            counter.textContent = input.value.length;
            if (max) counter.textContent += ` / ${max}`;
        }
    };
    setupCharCounter('descricao-mesa', 'char-count-mesa', 2000);
    setupCharCounter('descricao-jogador', 'char-count-jogador', 2000);
    setupCharCounter('titulo-campanha', 'char-count-titulo-campanha', 74);
    setupCharCounter('titulo-anuncio', 'char-count-titulo-anuncio', 74);

    const populateTags = (containerId, genresOnly = false) => {
        const container = document.getElementById(containerId);
        if (!container) return;
        const tagsToUse = genresOnly ? ALL_TAGS.filter(t => !['Iniciante', 'Intermediário', 'Veterano'].includes(t)) : ALL_TAGS;
        container.innerHTML = tagsToUse.map(tag => `<span class="tag" data-tag="${tag}">${tag}</span>`).join('');

        if (container.classList.contains('selectable')) {
            container.addEventListener('click', e => {
                const tag = e.target.closest('.tag');
                if (tag) {
                    const selected = container.querySelectorAll('.tag.selected').length;
                    if (selected < 3 || tag.classList.contains('selected')) {
                        tag.classList.toggle('selected');
                    } else {
                        showNotification("Limite Atingido", "Você pode selecionar no máximo 3 tags.");
                    }
                }
            });
        }
    };
    populateTags('tags-mesa');
    populateTags('tags-jogador');
    
    document.getElementById('btn-criar-mesa').addEventListener('click', () => {
        document.getElementById('form-criar-mesa').reset();
        document.getElementById('edit-mesa-id').value = '';
        document.querySelectorAll('#tags-mesa .tag.selected').forEach(t => t.classList.remove('selected'));
        document.getElementById('modal-mesa-title').textContent = "Criar Nova Mesa de RPG";
        openModal('modal-mesa');
    });
    document.getElementById('btn-anunciar-jogador').addEventListener('click', () => {
        document.getElementById('form-anunciar-jogador').reset();
        document.getElementById('edit-jogador-id').value = '';
        document.querySelectorAll('#tags-jogador .tag.selected').forEach(t => t.classList.remove('selected'));
        document.getElementById('modal-jogador-title').textContent = "Anunciar como Jogador";
        openModal('modal-jogador');
    });

    fetchPosts();
}

init();