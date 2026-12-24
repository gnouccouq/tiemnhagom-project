import { db, initHeader, escapeHTML } from "./utils.js";
import { collection, query, where, getDocs, orderBy } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

let allNewsData = [];
let currentFilteredData = [];
let currentPage = 1;
let currentSort = 'newest';
const ITEMS_PER_PAGE = 9;

function stripHtml(html) {
    if (!html) return '';
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
}

function getReadingMinutes(article) {
    const plain = stripHtml(article.content || article.excerpt || '');
    const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
    return Math.max(1, Math.round(words / 220));
}

function getExcerptText(article) {
    const raw = (article.excerpt || '').trim();
    if (raw) return raw;
    const plain = stripHtml(article.content || '');
    return plain.length > 170 ? `${plain.slice(0, 167)}...` : plain;
}

function getArticleHref(article) {
    const isLocalHost = window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
    const articleKey = encodeURIComponent(article.slug || article.id);
    return isLocalHost ? `article.html?id=${articleKey}` : `/blog/${articleKey}`;
}

function formatArticleMeta(article) {
    const date = article.createdAt ? new Date(article.createdAt.toDate()).toLocaleDateString('vi-VN') : 'Mới đây';
    const author = String(article.author || article.authorName || article.createdByName || '').trim() || 'Tiệm Nhà Gốm';
    const views = Math.max(0, Number(article.views) || 0);
    const readMin = getReadingMinutes(article);
    return { date, author, views, readMin };
}

function applySortAndRender() {
    const searchTerm = (document.getElementById('blog-search-input')?.value || '').toLowerCase().trim();
    const clearBtn = document.getElementById('blog-search-clear');
    if (clearBtn) clearBtn.classList.toggle('visible', searchTerm.length > 0);

    let list = [...allNewsData];

    if (searchTerm) {
        list = list.filter(n => {
            const titleMatch = n.title && n.title.toLowerCase().includes(searchTerm);
            const excerptMatch = n.excerpt && n.excerpt.toLowerCase().includes(searchTerm);
            const keywordMatch = (n.seoKeywords && n.seoKeywords.toLowerCase().includes(searchTerm))
                || (n.seoFocusKeyword && n.seoFocusKeyword.toLowerCase().includes(searchTerm));
            if (titleMatch || excerptMatch || keywordMatch) return true;
            if (n.content) {
                return stripHtml(n.content).toLowerCase().includes(searchTerm);
            }
            return false;
        });
    }

    if (currentSort === 'popular') {
        list.sort((a, b) => (Number(b.views) || 0) - (Number(a.views) || 0));
    } else {
        list.sort((a, b) => {
            const ta = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : 0;
            const tb = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : 0;
            return tb - ta;
        });
    }

    currentFilteredData = list;
    renderNews();
}

function renderNews() {
    const featuredWrap = document.getElementById('blog-featured');
    const container = document.getElementById('blog-list');
    const pagination = document.getElementById('blog-pagination');
    const countEl = document.getElementById('blog-total-count');
    const searchTerm = (document.getElementById('blog-search-input')?.value || '').trim();

    if (countEl) {
        countEl.textContent = `${currentFilteredData.length} bài viết`;
    }

    if (currentFilteredData.length === 0) {
        if (featuredWrap) featuredWrap.innerHTML = '';
        container.innerHTML = `
            <div class="blog-empty-state">
                <h3>Không tìm thấy bài viết phù hợp</h3>
                <p>Thử tìm bằng từ khóa khác hoặc xem lại toàn bộ các bài viết mới nhất từ Tiệm Nhà Gốm.</p>
                ${searchTerm ? '<button type="button" class="blog-empty-reset" id="btn-reset-blog-search">Xem tất cả bài viết</button>' : ''}
            </div>
        `;
        document.getElementById('btn-reset-blog-search')?.addEventListener('click', () => {
            const input = document.getElementById('blog-search-input');
            if (input) input.value = '';
            currentPage = 1;
            applySortAndRender();
        });
        if (pagination) pagination.innerHTML = '';
        return;
    }

    // Hiện bài viết nổi bật (Spotlight) ở trang 1 khi không tìm kiếm và có từ 2 bài trở lên
    const showFeatured = currentPage === 1 && !searchTerm && currentFilteredData.length >= 2;
    let gridSource = currentFilteredData;

    if (featuredWrap) {
        if (showFeatured) {
            const hero = currentFilteredData[0];
            const meta = formatArticleMeta(hero);
            const coverAlt = (hero.coverAlt && hero.coverAlt.trim()) ? hero.coverAlt.trim() : (hero.title || '');
            const href = getArticleHref(hero);
            const excerpt = getExcerptText(hero);
            const badgeLabel = currentSort === 'popular' ? 'Đọc nhiều nhất' : 'Mới nhất';

            featuredWrap.innerHTML = `
                <a href="${href}" class="blog-featured-card">
                    <div class="blog-featured-media">
                        <img src="${escapeHTML(hero.imageUrl || '../Asset/images/hero-bg.jpg')}" alt="${escapeHTML(coverAlt)}" loading="eager">
                        <span class="blog-featured-badge">${badgeLabel}</span>
                    </div>
                    <div class="blog-featured-body">
                        <div class="blog-meta-line">
                            <span>${meta.date}</span>
                            <span class="blog-meta-dot"></span>
                            <span>${escapeHTML(meta.author)}</span>
                            <span class="blog-meta-dot"></span>
                            <span>${meta.views.toLocaleString('vi-VN')} lượt xem</span>
                            <span class="blog-meta-dot"></span>
                            <span>${meta.readMin} phút đọc</span>
                        </div>
                        <h2>${escapeHTML(hero.title || '')}</h2>
                        <p class="blog-featured-excerpt">${escapeHTML(excerpt)}</p>
                        <span class="blog-featured-cta">
                            <span>Đọc bài viết</span>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <line x1="5" y1="12" x2="19" y2="12"></line>
                                <polyline points="12 5 19 12 12 19"></polyline>
                            </svg>
                        </span>
                    </div>
                </a>
            `;
            gridSource = currentFilteredData.slice(1);
        } else {
            featuredWrap.innerHTML = '';
        }
    }

    const totalPages = Math.max(1, Math.ceil(gridSource.length / ITEMS_PER_PAGE));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const paginatedItems = gridSource.slice(startIndex, startIndex + ITEMS_PER_PAGE);

    container.innerHTML = paginatedItems.map(n => {
        const meta = formatArticleMeta(n);
        const coverAlt = (n.coverAlt && n.coverAlt.trim()) ? n.coverAlt.trim() : (n.title || '');
        const href = getArticleHref(n);
        const excerpt = getExcerptText(n);

        return `
            <a href="${href}" class="blog-card">
                <div class="blog-card-media">
                    <img src="${escapeHTML(n.imageUrl || '../Asset/images/hero-bg.jpg')}" alt="${escapeHTML(coverAlt)}" loading="lazy">
                    <div class="blog-card-overlay">
                        <span class="blog-card-overlay-circle" aria-hidden="true">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <line x1="7" y1="17" x2="17" y2="7"></line>
                                <polyline points="7 7 17 7 17 17"></polyline>
                            </svg>
                        </span>
                    </div>
                </div>
                <div class="blog-info">
                    <div class="blog-meta-line">
                        <span>${meta.date}</span>
                        <span class="blog-meta-dot"></span>
                        <span>${escapeHTML(meta.author)}</span>
                        <span class="blog-meta-dot"></span>
                        <span>${meta.views.toLocaleString('vi-VN')} lượt xem</span>
                    </div>
                    <h3>${escapeHTML(n.title || '')}</h3>
                    <p class="blog-excerpt">${escapeHTML(excerpt)}</p>
                    <div class="blog-card-footer">
                        <span class="blog-read-time">${meta.readMin} phút đọc</span>
                        <span class="blog-read-more">
                            <span>Đọc tiếp</span>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <line x1="5" y1="12" x2="19" y2="12"></line>
                                <polyline points="12 5 19 12 12 19"></polyline>
                            </svg>
                        </span>
                    </div>
                </div>
            </a>
        `;
    }).join('');

    renderPagination(totalPages);
}

function renderPagination(totalPages) {
    const pagination = document.getElementById('blog-pagination');
    if (!pagination) return;

    if (totalPages <= 1) {
        pagination.innerHTML = '';
        return;
    }

    let html = '';

    if (currentPage > 1) {
        html += `<button type="button" class="blog-page-btn" data-page="${currentPage - 1}" aria-label="Trang trước">‹</button>`;
    }

    for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || (i >= currentPage - 1 && i <= currentPage + 1)) {
            html += `<button type="button" class="blog-page-btn ${i === currentPage ? 'active' : ''}" data-page="${i}">${i}</button>`;
        } else if (i === currentPage - 2 || i === currentPage + 2) {
            html += `<span style="display:inline-flex; align-items:center; padding: 0 4px; color:#A1A1AA;">…</span>`;
        }
    }

    if (currentPage < totalPages) {
        html += `<button type="button" class="blog-page-btn" data-page="${currentPage + 1}" aria-label="Trang sau">›</button>`;
    }

    pagination.innerHTML = html;

    pagination.querySelectorAll('.blog-page-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            currentPage = parseInt(e.currentTarget.dataset.page, 10);
            renderNews();
            const controls = document.querySelector('.blog-controls-bar');
            if (controls) {
                window.scrollTo({ top: controls.offsetTop - 96, behavior: 'smooth' });
            }
        });
    });
}

async function fetchNews() {
    const container = document.getElementById('blog-list');
    const countEl = document.getElementById('blog-total-count');
    try {
        const q = query(
            collection(db, "news"),
            where("status", "==", "published"),
            orderBy("createdAt", "desc")
        );
        const snap = await getDocs(q);

        if (snap.empty) {
            if (countEl) countEl.textContent = '0 bài viết';
            container.innerHTML = `
                <div class="blog-empty-state">
                    <h3>Chưa có bài viết nào</h3>
                    <p>Tiệm Nhà Gốm đang chuẩn bị những câu chuyện mới. Hẹn gặp lại bạn sớm nhé!</p>
                </div>
            `;
            return;
        }

        allNewsData = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

        const urlQ = new URLSearchParams(window.location.search).get('q');
        const searchInput = document.getElementById('blog-search-input');
        if (urlQ && urlQ.trim() && searchInput) {
            searchInput.value = urlQ.trim();
        }
        applySortAndRender();
    } catch (e) {
        console.error(e);
        if (countEl) countEl.textContent = 'Lỗi tải dữ liệu';
        container.innerHTML = `
            <div class="blog-empty-state">
                <h3>Không thể tải danh sách bài viết</h3>
                <p>Vui lòng tải lại trang để thử lại.</p>
            </div>
        `;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initHeader('../', () => fetchNews());

    const searchInput = document.getElementById('blog-search-input');
    const clearBtn = document.getElementById('blog-search-clear');

    if (searchInput) {
        searchInput.addEventListener('input', () => {
            currentPage = 1;
            applySortAndRender();
        });
    }

    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            if (searchInput) {
                searchInput.value = '';
                searchInput.focus();
            }
            currentPage = 1;
            applySortAndRender();
        });
    }

    document.querySelectorAll('.blog-sort-pill').forEach(pill => {
        pill.addEventListener('click', () => {
            document.querySelectorAll('.blog-sort-pill').forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            currentSort = pill.dataset.sort || 'newest';
            currentPage = 1;
            applySortAndRender();
        });
    });
});

