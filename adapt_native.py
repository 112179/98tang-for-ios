from pathlib import Path
R = Path(__file__).resolve().parent
p = R / '98-enhancer.user.js'
s=p.read_text()
s=s.replace("const commonJsReady = await isCommonJsLoaded();", "const commonJsReady = await isCommonJsLoaded(1200);")
s=s.replace("if (mainConfig.initFavorRecords) {\n            await safe(", "if (mainConfig.initFavorRecords && myUserId > 0) {\n            await safe(")
s=s.replace("showNativeWarningPopup('收藏失败，按 F12 查看原因');", "showNativeWarningPopup('收藏失败，请确认已登录后重试');")
s=s.replace("const isPostListPage = /fid=\\d+/.test(currentUrl) || /forum-(\\d+)-\\d+\\.html/.test(currentUrl);", "const isPostListPage = /fid=\\d+/.test(currentUrl) || /forum-(\\d+)-\\d+\\.html/.test(currentUrl) || !!document.querySelector('.threadlist .n5_htmk');")
a=s.index('        if (isSearchPage) {');b=s.index('        if (mainConfig.enableSortByDateline',a)
s=s[:a]+'''        if (isSearchPage) {
            await safe('搜索结果页', async () => {
                const getThreads = (root) => Array.from(root.querySelectorAll('#threadlist .pbw, #threadlist .n5_htmk, .threadlist .n5_htmk'));
                const threadList = getThreads(document);
                if (!threadList.length) return;
                const highOrHideSearchList = async (nodes) => {
                    const usersConfigStore = await usersConfigCacheAccess.read();
                    for (const postItem of nodes) {
                        const citeElement = postItem.querySelector('p:nth-child(4) span a') || postItem.querySelector('.n5_mktbmc a[href*="uid="], span a[href*="uid="]');
                        if (!citeElement) continue;
                        const userId = extractUidFromURL(citeElement.href);
                        const userConfig = await getUserConfig(userId, citeElement.textContent.trim(), usersConfigStore);
                        highlightOrHidePost(postItem, citeElement, userConfig);
                    }
                };
                const sectionMap = new Map();
                const querySectionLink = (thread, fid) => {
                    const link = thread.querySelector(fid ? `a[href*="fid=${fid}"], a[href^="forum-${fid}"]` : 'a[href*="fid="], a[href^="forum-"]');
                    if (!link) return null;
                    const url = new URL(link.href);
                    const fidValue = fid || url.searchParams.get('fid') || url.pathname.match(/forum-(\\d+)-\\d+\\.html/)?.[1];
                    return fidValue ? { sectionLink: link, fid: fidValue, sectionName: link.textContent.trim() } : null;
                };
                const processThread = (thread) => {
                    const link = querySectionLink(thread);
                    if (link) {
                        if (!sectionMap.has(link.fid)) sectionMap.set(link.fid, { name: link.sectionName, elements: [] });
                        sectionMap.get(link.fid).elements.push(thread);
                    }
                };
                const applyFilterToNewThreads = async (newThreads) => {
                    const hidden = await searchHiddenSectionsAccess.read();
                    for (const thread of newThreads) {
                        const link = querySectionLink(thread);
                        if (link && hidden[link.fid]) thread.style.display = 'none';
                    }
                };
                const updateFilterButtons = async () => {
                    const hidden = await searchHiddenSectionsAccess.read();
                    for (const [fid, section] of sectionMap) {
                        const existing = filterContainer.querySelector(`.ese-filter-button[data-fid="${fid}"]`);
                        if (existing) {
                            existing.querySelector('.ese-filter-button-count').textContent = section.elements.length <= 99 ? section.elements.length : '99+';
                            existing.classList.toggle('ese-hidden', !!hidden[fid]);
                        } else await addFilterSectionButton(section, fid);
                    }
                };
                const addFilterSectionButton = async (section, fid) => {
                    const hidden = await searchHiddenSectionsAccess.read();
                    const button = addElem(filterContainer, 'a', 'ese-filter-button');
                    button.textContent = section.name; button.dataset.fid = fid;
                    button.classList.toggle('ese-hidden', !!hidden[fid]);
                    button.addEventListener('click', throttle(async () => {
                        await searchHiddenSectionsAccess.update(async data => {
                            data[fid] = !data[fid]; button.classList.toggle('ese-hidden', data[fid]);
                            section.elements.forEach(thread => { thread.style.display = data[fid] ? 'none' : ''; }); return data;
                        });
                    }, 300, { trailing: false }));
                    insertBeforeElem(button, 'span', 'ese-filter-button-count').textContent = section.elements.length;
                };
                let isLoading = false, lastLoadedTime = Date.now(), finished = false;
                const nextLink = () => document.querySelector('.pg a.nxt, .page a.nxt, a.nxt');
                const sentinel = addElem(document.body, 'div'); sentinel.style.height = '1px';
                const filterContainer = addElem(document.body, 'div', 'ese-filter-container');
                const loadNextPage = async () => {
                    if (isLoading || finished) return;
                    const next = nextLink();
                    if (!next) { finished = true; loadNextPageObserver.disconnect(); sentinel.remove(); return; }
                    isLoading = true;
                    const indicator = createLoadingIndicator('加载中...');
                    const waitTime = Math.max(0, LOAD_TIME_LIMIT - (Date.now() - lastLoadedTime));
                    try {
                        await sleep(waitTime);
                        const doc = await fetchGetPage(next.href);
                        const errorMessage = doc.querySelector('#messagetext.alert_error')?.textContent || '';
                        if (errorMessage.includes('刷新过于频繁')) { showNativeWarningPopup('翻页过快，请稍后下拉重试'); return; }
                        const newThreads = getThreads(doc);
                        if (!newThreads.length) { finished = true; loadNextPageObserver.disconnect(); sentinel.remove(); return; }
                        const listWrap = document.querySelector('#threadlist ul') || document.querySelector('#threadlist') || document.querySelector('.threadlist');
                        for (const thread of newThreads) { thread.classList.add('ese-fade-in'); listWrap?.appendChild(thread); processThread(thread); }
                        const newPagination = doc.querySelector('.pgs.cl.mbm, .pg, .page');
                        const pagination = document.querySelector('.pgs.cl.mbm, .pg, .page');
                        if (pagination && newPagination) pagination.replaceWith(newPagination);
                        await highOrHideSearchList(newThreads);
                        if (mainConfig.enableSectionFilterSearch) { await applyFilterToNewThreads(newThreads); await updateFilterButtons(); }
                        document.body.appendChild(sentinel);
                    } catch (e) { ERR('搜索自动翻页失败', e); }
                    finally { isLoading = false; lastLoadedTime = Date.now(); indicator.remove(); }
                };
                const loadNextPageObserver = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) loadNextPage(); }, { root: null, rootMargin: '50% 0px', threshold: 0 });
                await highOrHideSearchList(threadList);
                if (mainConfig.enableSectionFilterSearch) { threadList.forEach(processThread); await applyFilterToNewThreads(threadList); await updateFilterButtons(); }
                if (mainConfig.enableAutoPaginationSearch) loadNextPageObserver.observe(sentinel);
            });
        }

'''+s[b:]
a=s.index('        const isThreadPage =');b=s.index('        const initConfigPanel',a)
s=s[:a]+'''        const isThreadPage = /(?:[?&]tid=\\d+|\\/thread-\\d+-)/.test(currentUrl);
        if (isThreadPage) {
            await safe('帖子页用户按钮', async () => {
                const seen = new Set();
                const posts = Array.from(document.querySelectorAll('table[id^=pid], .plc'));
                for (const thread of posts) {
                    const userInfoEle = thread.querySelector('div[id^=favatar] .authi a') || thread.querySelector('.n5_nrhyxx a[href*="uid="], .n5_nrytb a[href*="uid="], .authi a[href*="uid="]');
                    if (!userInfoEle || thread.querySelector('.ese-thread-userinfo-button')) continue;
                    const userId = extractUidFromURL(userInfoEle.href);
                    const username = userInfoEle.textContent.trim();
                    if (!userId || seen.has(thread)) continue;
                    seen.add(thread);
                    const userConfig = await getUserConfig(userId, username);
                    if (userConfig?.favored) { userInfoEle.style.fontWeight = 'bold'; userInfoEle.style.color = 'dodgerblue'; }
                    if (userConfig?.blocked) { thread.style.display = 'none'; }
                    const userInfoContainer = thread.querySelector('div[id^=favatar] .authi') || thread.querySelector('.n5_nrhyxx, .n5_nrytb, .authi');
                    if (userInfoContainer) {
                        const favorUserBtn = addElem(userInfoContainer, 'a', 'ese-thread-userinfo-button');
                        favorUserBtn.textContent = userConfig?.favored ? ' 🔖' : ' ➕'; favorUserBtn.title = '收藏用户';
                        favorUserBtn.addEventListener('click', async () => { if (await favorUser(userId, username)) location.reload(); });
                        const blockUserBtn = addElem(userInfoContainer, 'a', 'ese-thread-userinfo-button');
                        blockUserBtn.textContent = userConfig?.blocked ? ' ↩️' : ' 🚫'; blockUserBtn.title = '屏蔽用户';
                        blockUserBtn.addEventListener('click', async () => { if (await blockUser(userId, username)) location.reload(); });
                    }
                }
            });
        }

'''+s[b:]
s=s.replace("observer.observe(document.body, { childList: true, subtree: true });", "const listRoot = document.querySelector('.threadlist, #threadlist, #ct');\n                if (listRoot) observer.observe(listRoot, { childList: true });")
s=s.replace("const postsList = (scope || document).querySelectorAll('tbody[id^=\"normalthread_\"]')", "const postsList = (scope || document).querySelectorAll('tbody[id^=\"normalthread_\"], .n5_htmk')")
s=s.replace('panelTitleEle.innerText = CONFIG_PANEL_NAME', 'panelTitleEle.textContent = CONFIG_PANEL_NAME')
s=s.replace('panelTitleEle.href = enhancerUrl', "panelTitleEle.removeAttribute('href')")
s=s.replace("const renderConfigForm = () => {", "const renderConfigForm = () => {\n                document.querySelectorAll('.ese-config-panel-container').forEach(e => e.remove());")
s=s.replace("userTagIcon.addEventListener('click', function() {", "userTagIcon.addEventListener('click', async function() {")
s=s.replace("usersConfigCacheAccess.update(data => {\n                                        delete data[userId];", "await usersConfigCacheAccess.update(data => {\n                                        delete data[userId];")
s=s.replace("return data;\n                                    });\n                                }\n                            });", "return data;\n                                    });\n                                    configPanel.classList.remove('ese-config-saving');\n                                }\n                            });")
(R / 'web' / 'enhancer.js').write_text(s)
print('增强脚本适配完成',len(s),'字符')
