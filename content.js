// ==========================================================================
// Enterprise ERP Runtime Optimizer - Content Script Oficial
// Correções estruturais do ERP, Limite 500, Finalização em Lote com Confirmação
// ==========================================================================

function extrairTimestamp(dataStr) {
    if (!dataStr) return null;
    const match = /\/Date\((-?\d+)/.exec(dataStr);
    if (match) {
        return parseInt(match[1], 10);
    }
    const parsed = Date.parse(dataStr);
    return isNaN(parsed) ? null : parsed;
}

// Utilitário 100% blindado para obter elemento DOM de componentes ExtJS ou nós nativos
function extrairDom(cmp) {
    if (!cmp) return null;
    try {
        if (cmp.nodeType) return cmp;
        if (cmp.dom && cmp.dom.nodeType) return cmp.dom;
        if (typeof cmp.getEl === 'function') {
            var el = cmp.getEl();
            if (el) {
                if (el.dom && el.dom.nodeType) return el.dom;
                if (el.nodeType) return el;
            }
        }
        if (cmp.id && typeof cmp.id === 'string') {
            return document.getElementById(cmp.id);
        }
    } catch(e) {}
    return null;
}

function isVisivelNoDom(cmp) {
    var dom = extrairDom(cmp);
    return !!(dom && dom.offsetParent !== null && dom.offsetWidth > 0 && dom.offsetHeight > 0);
}

// --------------------------------------------------------------------------
// 1. Controle de Ações do Usuário e Interação
// --------------------------------------------------------------------------
let primeiraCargaFeita = false;
let ultimoMomentoUsuario = Date.now();

const registrarInteracaoUsuario = () => {
    ultimoMomentoUsuario = Date.now();
    try {
        sessionStorage.setItem('ULTIMO_CLIQUE_MANUAL', String(Date.now()));
    } catch (e) {}
};

['mousedown', 'mouseup', 'click', 'pointerdown', 'keydown', 'keyup', 'input', 'change'].forEach(evt => {
    window.addEventListener(evt, registrarInteracaoUsuario, { capture: true, passive: true });
    document.addEventListener(evt, registrarInteracaoUsuario, { capture: true, passive: true });
});

// --------------------------------------------------------------------------
// 2. Blindagem contra erros e alertas de DOM do ExtJS 4.1.1
// --------------------------------------------------------------------------
const originalAlert = window.alert;
window.alert = function(msg) {
    if (typeof msg === 'string' && (
        msg.includes("reading 'dom'") || 
        msg.includes("Cannot read property 'dom' of null") || 
        msg.includes("Cannot read properties of undefined") ||
        msg.includes("Erro de script") || 
        msg.includes("12910")
    )) {
        console.warn('[ERP Optimizer] Alert de erro de DOM bloqueado para não travar a tela:', msg);
        return;
    }
    return originalAlert.apply(this, arguments);
};

window.addEventListener('error', function(event) {
    if (event.message && (
        event.message.includes("reading 'dom'") || 
        event.message.includes("Cannot read property 'dom' of null") ||
        event.message.includes("Cannot read properties of undefined")
    )) {
        console.warn('[ERP Optimizer] Erro de DOM suprimido com sucesso:', event.message);
        event.preventDefault();
        event.stopImmediatePropagation();
        return true;
    }
}, true);

window.onerror = function(message) {
    if (typeof message === 'string' && (
        message.includes("reading 'dom'") || 
        message.includes("Cannot read property 'dom' of null") ||
        message.includes("Cannot read properties of undefined")
    )) {
        console.warn('[ERP Optimizer] Alerta de erro de DOM suprimido via onerror:', message);
        return true;
    }
    return false;
};

// --------------------------------------------------------------------------
// 3. Limpeza de máscaras presas e botões órfãos do topo
// --------------------------------------------------------------------------
function limparMascarasOrfas() {
    try {
        var temJanelaModal = false;
        if (window.Ext && window.Ext.ComponentQuery) {
            var janelas = window.Ext.ComponentQuery.query('window');
            temJanelaModal = janelas.some(w => w.modal && w.isVisible && w.isVisible(true) && w.rendered && !w.isDestroyed);
            if (window.Ext.Msg && window.Ext.Msg.isVisible && window.Ext.Msg.isVisible()) {
                temJanelaModal = true;
            }
        }

        if (!temJanelaModal) {
            document.querySelectorAll('.x-mask').forEach(m => {
                m.style.display = 'none';
                m.style.opacity = '0';
                m.style.pointerEvents = 'none';
            });
            document.querySelectorAll('.x-mask-msg').forEach(m => {
                m.style.display = 'none';
            });
            if (window.Ext && window.Ext.WindowManager) {
                if (window.Ext.WindowManager.mask) {
                    try { window.Ext.WindowManager.mask.hide(); } catch(e){}
                }
                if (window.Ext.WindowManager._mask) {
                    try { window.Ext.WindowManager._mask.hide(); } catch(e){}
                }
            }
        }
    } catch (e) {}
}

// Fecha apenas o diálogo de espera ("trabalhando" / barra de progresso) de Autorização de Produção quando necessário
function fecharPopupAutorizacaoProducao() {
    try {
        if (window.Ext) {
            // 1. Fecha APENAS o diálogo de espera do Ext.Msg ("trabalhando" / "aguarde"), NUNCA alertas de erro, aviso ou confirmação
            if (window.Ext.Msg && typeof window.Ext.Msg.isVisible === 'function' && window.Ext.Msg.isVisible()) {
                try {
                    var tit = (window.Ext.Msg.title || (window.Ext.Msg.header && window.Ext.Msg.header.title) || '').toString().toLowerCase();
                    var msgText = (window.Ext.Msg.msg && window.Ext.Msg.msg.html ? window.Ext.Msg.msg.html : '').toString().toLowerCase();

                    var ehApenasBarraEspera = (tit.indexOf('autoriza') !== -1 || tit.indexOf('trabalhando') !== -1 || msgText.indexOf('trabalhando') !== -1 || msgText.indexOf('aguarde') !== -1);
                    var ehMensagemErroOuAviso = (tit.indexOf('erro') !== -1 || tit.indexOf('atenção') !== -1 || tit.indexOf('atencao') !== -1 || tit.indexOf('aviso') !== -1 || tit.indexOf('falha') !== -1 || tit.indexOf('alerta') !== -1);

                    if (ehApenasBarraEspera && !ehMensagemErroOuAviso) {
                        if (typeof window.Ext.Msg.hide === 'function') window.Ext.Msg.hide();
                    }
                } catch(e) {}
            }

            // 2. Procura qualquer janela de progresso específica travada
            if (window.Ext.ComponentQuery) {
                var janelas = window.Ext.ComponentQuery.query('window') || [];
                janelas.forEach(function(w) {
                    if (w && !w.isDestroyed) {
                        var t = (w.title || '').toString().toLowerCase();
                        if (t.indexOf('autorização de produção') !== -1 && w.down && w.down('progressbar')) {
                            try { w.close(); } catch(e) { try { w.hide(); } catch(e2){} }
                        }
                    }
                });
            }

            // 3. Oculta suavemente a máscara de Loading do grid de produção (sem destruir o LoadMask)
            var grid = obterGridProducaoAtivo();
            if (grid) {
                try {
                    if (grid.loadMask && typeof grid.loadMask.hide === 'function') grid.loadMask.hide();
                    var view = grid.getView ? grid.getView() : null;
                    if (view && view.loadMask && typeof view.loadMask.hide === 'function') view.loadMask.hide();
                } catch(e) {}
            }
        }

        limparMascarasOrfas();
    } catch(err) {
        console.warn('[ERP Optimizer] Erro ao fechar popup de autorização:', err);
    }
}

// Recarrega os dados do grid após autorizações ou finalizações para exibir o novo status (verde / autorizado)
function recarregarGridAposOperacaoProducao() {
    try {
        window.__ERP_CACHE_LIBERACAO = null;
        var grid = obterGridProducaoAtivo();
        if (!grid || !grid.rendered || grid.isDestroyed) return;

        var pt = grid.down ? grid.down('pagingtoolbar') : null;
        var store = grid.getStore ? grid.getStore() : null;

        if (pt && typeof pt.doRefresh === 'function') {
            pt.doRefresh();
        } else if (store && typeof store.loadPage === 'function') {
            store.loadPage(store.currentPage || 1);
        }
    } catch(e) {
        console.warn('[ERP Optimizer] Erro ao recarregar grade pós-operação:', e);
    }
}

function limparBotoesOrfaosDoTopo() {
    try {
        var btnFlutuante = document.getElementById('erp_btn_flutuante_finalizar');
        if (btnFlutuante) {
            btnFlutuante.remove();
        }
        var flutuantes = document.querySelectorAll('[id*="btn_flutuante"]');
        flutuantes.forEach(b => b.remove());

        var diretos = document.querySelectorAll('body > .x-btn, body > div.x-btn');
        diretos.forEach(btn => {
            if (btn.innerText && btn.innerText.includes('Finalizar')) {
                btn.remove();
            }
        });

        var todosBotoes = document.querySelectorAll('.x-btn');
        todosBotoes.forEach(btn => {
            if (btn.closest && (btn.closest('.x-grid') || btn.closest('.x-window') || btn.closest('.x-toolbar'))) {
                return;
            }
            if (btn.innerText && btn.innerText.trim() === 'Finalizar') {
                btn.remove();
            }
        });
    } catch (e) {}
}

document.addEventListener('click', () => {
    limparBotoesOrfaosDoTopo();
    limparMascarasOrfas();
    limparElementosInjetadosDeOutrosGrids();
    preencherDatasPadraoProducao();
    preencherDatasPadraoManutencaoDeDatas();
    configurarJanelasAlteracaoDatasManutencao();
    var gridConf = obterGridConfirmacaoManutencaoDatas();
    if (gridConf) configurarGridConfirmacaoManutencaoDatas(gridConf);
}, true);

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        limparMascarasOrfas();
        fecharPopupAutorizacaoProducao();
    }
}, true);

setInterval(limparBotoesOrfaosDoTopo, 2000);

function mostrarToastNotificacao(texto, corBorda = '#15428b') {
    try {
        var toast = document.createElement('div');
        toast.innerHTML = texto;
        toast.style.cssText = 'position: fixed; top: 20px; right: 20px; z-index: 9999999; ' +
                              'background: #ffffff; color: #15428b; padding: 10px 18px; border-radius: 4px; ' +
                              'font-family: tahoma, arial, verdana, sans-serif; font-size: 12px; font-weight: bold; ' +
                              'box-shadow: 0 4px 15px rgba(0,0,0,0.18); border: 1px solid #a3bde3; ' +
                              'border-left: 5px solid ' + corBorda + '; transition: opacity 0.4s ease; pointer-events: none;';
        document.body.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = '0';
            setTimeout(() => { toast.remove(); }, 400);
        }, 3200);
    } catch(e) {}
}

// --------------------------------------------------------------------------
// 4. Localização Inteligente do Grid e da Seleção Ativa (Multi-Camadas)
// --------------------------------------------------------------------------

// Identifica se o grid pertence à aba de Dados de Apontamento (NUNCA deve ser tratado como grid de OPs)
function isGridDeApontamentos(grid) {
    if (!grid || grid.isDestroyed) return false;

    var itemId = String(grid.itemId || grid.itemid || '').toLowerCase();
    if (itemId === 'listadeapontamentosproducao' || itemId.indexOf('apontamento') !== -1) return true;

    var xtype = String(grid.xtype || '').toLowerCase();
    if (xtype === 'listviewdeapontamentoscontroledeproducao' || xtype.indexOf('apontamento') !== -1) return true;

    var cls = String(grid.$className || '');
    if (cls.indexOf('ListViewDeApontamentos') !== -1 || cls.indexOf('ApontamentosControleDeProducao') !== -1) return true;

    if (grid.store) {
        var sCls = String(grid.store.$className || '');
        if (sCls.indexOf('StoreDeApontamento') !== -1) return true;
        if (grid.store.proxy && grid.store.proxy.url && grid.store.proxy.url.indexOf('ListarApontamentos') !== -1) return true;
    }

    var headerCt = grid.headerCt || (grid.getView && grid.getView().headerCt);
    if (headerCt && typeof headerCt.getGridColumns === 'function') {
        try {
            var cols = headerCt.getGridColumns() || [];
            for (var i = 0; i < cols.length; i++) {
                var dIndex = cols[i] ? cols[i].dataIndex : '';
                if (dIndex === 'Acao' || dIndex === 'QuantidadeApontada' || dIndex === 'Hora') {
                    return true;
                }
            }
        } catch(e) {}
    }

    return false;
}

// Identifica se um grid pertence com 100% de precisão ao Painel de Controle de Produção (Aba 1: Consulta de OP)
function isGridDeProducao(grid) {
    if (!grid || grid.isDestroyed) return false;

    // Se for o grid da segunda aba (Dados de Apontamento), rejeita categoricamente
    if (isGridDeApontamentos(grid)) return false;

    // Se for grid de manutenção de datas, rejeita categoricamente
    if (typeof isGridSelecaoManutencaoDatas === 'function' && isGridSelecaoManutencaoDatas(grid)) return false;
    if (typeof isGridConfirmacaoManutencaoDatas === 'function' && isGridConfirmacaoManutencaoDatas(grid)) return false;

    // 1. itemId específico da tela de Controle de Produção (Aba 1: Consulta de Ordem de Produção)
    var itemId = String(grid.itemId || grid.itemid || '').toLowerCase();
    if (itemId === 'listordensdeproducaoparacontrole') return true;

    // 2. xtype ou classe do componente ESTRITAMENTE do ListViewDePainelDeControleDeProducao
    var xtype = String(grid.xtype || '').toLowerCase();
    if (xtype === 'listviewdepaineldecontroledeproducao') return true;

    var cls = String(grid.$className || '');
    if (cls === 'GMF.view.dominio.Industria.PainelDeControleDeProducao.ListViewDePainelDeControleDeProducao' ||
        cls.endsWith('.ListViewDePainelDeControleDeProducao')) return true;

    // 3. Store de Produção (ListarProducao - NUNCA ListarApontamentos)
    if (grid.store) {
        var sCls = String(grid.store.$className || '');
        if (sCls.indexOf('StoreDeApontamento') !== -1) return false;
        if (sCls.indexOf('StoreDePainelDeControleDeProducao') !== -1) return true;
        if (grid.store.proxy && grid.store.proxy.url) {
            if (grid.store.proxy.url.indexOf('ListarApontamentos') !== -1) return false;
            if (grid.store.proxy.url.indexOf('PainelDeControleDeProducao/ListarProducao') !== -1 ||
                grid.store.proxy.url.indexOf('PainelDeControleDeProducao') !== -1) return true;
        }
    }

    // 4. Colunas características obrigatórias (ORP + Coluna de Produção)
    var headerCt = grid.headerCt || (grid.getView && grid.getView().headerCt);
    if (headerCt && typeof headerCt.getGridColumns === 'function') {
        try {
            var cols = headerCt.getGridColumns() || [];
            var temOrp = false;
            var temProducao = false;
            for (var i = 0; i < cols.length; i++) {
                var dIndex = cols[i] ? cols[i].dataIndex : '';
                if (dIndex === 'Acao') return false; // NUNCA existe dataIndex Acao no grid de produção!
                if (dIndex === 'NumeroCompletoDocumento') temOrp = true;
                if (dIndex === 'TotalEmPercentualApontado' || dIndex === 'EstagioProducao' || dIndex === 'IDDoDocumentoDePrevisaoDeProducao') {
                    temProducao = true;
                }
            }
            if (temOrp && temProducao) return true;
        } catch(e) {}
    }

    return false;
}

// Obtém com segurança a instância do Grid a partir de uma View de Tabela (Ext.view.Table)
function obterGridDaView(view) {
    if (!view) return null;
    if (view.panel && (view.panel.isXType || view.panel.columns || view.panel.headerCt)) return view.panel;
    if (view.grid && (view.grid.isXType || view.grid.columns || view.grid.headerCt)) return view.grid;
    if (view.ownerCt && (view.ownerCt.isXType || view.ownerCt.columns || view.ownerCt.headerCt)) return view.ownerCt;
    if (typeof view.up === 'function') {
        try {
            var g = view.up('grid') || view.up('gridpanel') || view.up('tablepanel');
            if (g) return g;
        } catch(e) {}
    }
    return null;
}

// Remove imediatamente qualquer botão ou modificação de limite que tenha sido aplicada indevidamente em telas fora do Painel de Produção (ex: Lista de Itens, Sequência de Operações)
function limparElementosInjetadosDeOutrosGrids() {
    if (!window.Ext) return;
    try {
        var todosGrids = [];
        if (window.Ext.ComponentQuery) {
            try {
                todosGrids = window.Ext.ComponentQuery.query('grid') || [];
            } catch(e) {}
        }
        if (todosGrids.length === 0 && window.Ext.ComponentManager && window.Ext.ComponentManager.each) {
            try {
                window.Ext.ComponentManager.each(function(id, cmp) {
                    if (cmp && (cmp.isXType && cmp.isXType('grid') || cmp.columns)) {
                        todosGrids.push(cmp);
                    }
                });
            } catch(e) {}
        }

        todosGrids.forEach(function(g) {
            if (!g || g.isDestroyed) return;
            // Ignora o verdadeiro Grid de Produção e os Grids de Manutenção de Datas / Histórico / Sequência de Operações
            if (isGridDeProducao(g) || isGridSelecaoManutencaoDatas(g) || isGridConfirmacaoManutencaoDatas(g) || isGridHistoricoManutencaoDatas(g) || isGridOperacoesSequencia(g)) return;

            // 1. Limpa componentes indevidos da Toolbar Superior
            var topTb = g.down ? g.down('toolbar[dock="top"]') : null;
            if (topTb) {
                var seletoresTop = [
                    '#chkModoLiberacaoTop',
                    '#btnOpsBloqueadasMRP',
                    '#btnMrpBloqueadasTop',
                    '#btnFinalizarSelecionadasTop',
                    '#lblProgressoChunksTop'
                ];
                var alterouTop = false;
                seletoresTop.forEach(function(sel) {
                    var cmp = topTb.down ? topTb.down(sel) : null;
                    if (cmp) {
                        try {
                            topTb.remove(cmp, true);
                            alterouTop = true;
                        } catch(e) {}
                    }
                });
                if (alterouTop && topTb.updateLayout) {
                    topTb.updateLayout();
                }
            }

            // 2. Limpa botão indevido e restaura pageSize da PagingToolbar (rodapé)
            var pt = g.down ? g.down('pagingtoolbar') : null;
            if (pt) {
                var btnPt = pt.down ? pt.down('#btnFinalizarSelecionadasPt') : null;
                var alterouPt = false;
                if (btnPt) {
                    try {
                        var idx = pt.items ? pt.items.indexOf(btnPt) : -1;
                        if (idx > 0) {
                            var prev = pt.items.getAt(idx - 1);
                            if (prev && prev.isXType && prev.isXType('tbseparator')) {
                                try { pt.remove(prev, true); } catch(e){}
                            }
                        }
                        pt.remove(btnPt, true);
                        alterouPt = true;
                    } catch(e) {}
                }

                var store = g.getStore ? g.getStore() : pt.store;
                if (store && (pt.pageSize === 500 || store.pageSize === 500)) {
                    var tamanhoOriginal = 30; // Padrão do ERP
                    if (store.self && store.self.prototype && store.self.prototype.pageSize && store.self.prototype.pageSize !== 500) {
                        tamanhoOriginal = store.self.prototype.pageSize;
                    } else if (store.data && store.data.length > 0 && store.data.length < 500) {
                        tamanhoOriginal = store.data.length;
                    }

                    store.pageSize = tamanhoOriginal;
                    pt.pageSize = tamanhoOriginal;

                    if (store.proxy && store.proxy.extraParams) {
                        delete store.proxy.extraParams.limit;
                        delete store.proxy.extraParams.pageSize;
                    }

                    alterouPt = true;
                    if (typeof pt.onLoad === 'function') {
                        try { pt.onLoad(); } catch(e) {}
                    }
                }

                if (alterouPt && pt.updateLayout) {
                    pt.updateLayout();
                }
            }

            // 3. Restaura colunas que possam ter sido contaminadas em telas externas (ex: Sequência de Operações ou Dados de Apontamento)
            var headerCt = g.headerCt || (g.getView && g.getView().headerCt);
            if (headerCt) {
                var cols = (typeof headerCt.getGridColumns === 'function' ? headerCt.getGridColumns() : null) || (headerCt.items && headerCt.items.items) || [];
                var alterouCol = false;
                for (var cIdx = 0; cIdx < cols.length; cIdx++) {
                    var c = cols[cIdx];
                    if (!c) continue;
                    var headerTxt = String(c.text || c.header || '').trim();
                    var dIndex = String(c.dataIndex || '').trim();

                    // Se for a coluna de Ação do grid de Apontamentos (dataIndex: 'Acao')
                    if (dIndex === 'Acao') {
                        if (c.renderer === renderizarBotaoFinalizarInline || c._rendererOtimizadoFinalizar) {
                            delete c._rendererOtimizadoFinalizar;
                            if (c.origRenderer && c.origRenderer !== renderizarBotaoFinalizarInline) {
                                c.renderer = c.origRenderer;
                            } else {
                                delete c.renderer;
                                c.renderer = null;
                            }
                            c.width = 40;
                            c.text = 'Ação';
                            c.header = 'Ação';
                            alterouCol = true;
                        }
                    } else if (headerTxt === 'Dependências' || headerTxt === 'Dependencias' || c._headerOriginal === 'Dependências') {
                        if (c.renderer === renderizarBotaoFinalizarInline || c._rendererOtimizadoFinalizar) {
                            delete c._rendererOtimizadoFinalizar;
                            var originalFn = window.formatarDependencias || c.origRenderer;
                            c.renderer = originalFn;
                            c.origRenderer = originalFn;
                            c.text = 'Dependências';
                            c.header = 'Dependências';
                            c.width = 40;
                            alterouCol = true;
                        }
                    } else if (c._rendererOtimizadoFinalizar || c.renderer === renderizarBotaoFinalizarInline) {
                        delete c._rendererOtimizadoFinalizar;
                        if (c.origRenderer && c.origRenderer !== renderizarBotaoFinalizarInline) {
                            c.renderer = c.origRenderer;
                        } else {
                            delete c.renderer;
                            c.renderer = null;
                        }
                        if (c._headerOriginal) {
                            c.text = c._headerOriginal;
                            c.header = c._headerOriginal;
                        }
                        alterouCol = true;
                    }

                    if (c._rendererOtimizadoProgressBar || c.renderer === renderizarProgressBarInline) {
                        delete c._rendererOtimizadoProgressBar;
                        if (c.origRenderer && c.origRenderer !== renderizarProgressBarInline) {
                            c.renderer = c.origRenderer;
                        } else {
                            delete c.renderer;
                            c.renderer = null;
                        }
                        alterouCol = true;
                    }
                }
                if (alterouCol && g.rendered && g.getView && g.getView().refresh) {
                    try { g.getView().refresh(); } catch(e) {}
                }
            }
        });
    } catch(err) {
        console.warn('[ERP Optimizer] Erro ao limpar elementos de outros grids:', err);
    }
}

// Encontra o grid da tela ATIVA de Produção que está visível no DOM (NUNCA grids de outras telas)
function obterGridProducaoAtivo() {
    if (!window.Ext) return null;
    
    var candidatos = [];
    if (window.Ext.ComponentQuery) {
        try {
            var seletores = [
                'listviewdepaineldecontroledeproducao',
                '[itemId="listOrdensDeProducaoParaControle"]',
                '[itemid="listOrdensDeProducaoParaControle"]'
            ];
            seletores.forEach(function(sel) {
                try {
                    var list = window.Ext.ComponentQuery.query(sel) || [];
                    list.forEach(function(item) {
                        var target = (item.isXType && (item.isXType('grid') || item.isXType('gridpanel'))) ? item : (item.grid || item.ownerCt || item);
                        if (target && isGridDeProducao(target) && candidatos.indexOf(target) === -1) {
                            candidatos.push(target);
                        }
                    });
                } catch(e) {}
            });
        } catch(e) {}
    }
    
    if (candidatos.length === 0 && window.Ext.ComponentManager && window.Ext.ComponentManager.each) {
        try {
            window.Ext.ComponentManager.each(function(id, cmp) {
                if (cmp && isGridDeProducao(cmp)) {
                    if (candidatos.indexOf(cmp) === -1) candidatos.push(cmp);
                }
            });
        } catch(e) {}
    }

    if (candidatos.length === 0) {
        return null;
    }

    var gridsValidos = candidatos.filter(function(g) {
        return g && !g.isDestroyed && g.rendered;
    });
    
    if (gridsValidos.length === 0) {
        return null;
    }
    
    // Procura o grid de produção que está fisicamente visível no DOM
    for (var i = gridsValidos.length - 1; i >= 0; i--) {
        var g = gridsValidos[i];
        if (isVisivelNoDom(g) || (g.isVisible && g.isVisible(true))) {
            return g;
        }
    }
    
    // Se a aba de Produção não estiver visível (ex: usuário está na aba de Itens), retorna null
    return null;
}

// Extrai os registros selecionados varrendo apenas os grids de PRODUÇÃO por todos os métodos
function obterRegistrosSelecionadosGeral() {
    if (!window.Ext) return { grid: null, records: [] };

    var candidatos = [];
    var gAtivo = obterGridProducaoAtivo();
    if (gAtivo && isGridDeProducao(gAtivo)) candidatos.push(gAtivo);

    if (window.Ext.ComponentQuery) {
        try {
            var list = window.Ext.ComponentQuery.query('grid') || [];
            list.forEach(function(g) {
                if (g && isGridDeProducao(g) && candidatos.indexOf(g) === -1) candidatos.push(g);
            });
        } catch(e) {}
    }

    // Ordena os candidatos priorizando o que está visível no DOM (100% seguro)
    try {
        candidatos.sort(function(a, b) {
            var visA = isVisivelNoDom(a) ? 1 : 0;
            var visB = isVisivelNoDom(b) ? 1 : 0;
            return visB - visA;
        });
    } catch(e) {}

    for (var i = 0; i < candidatos.length; i++) {
        var g = candidatos[i];
        if (!g || g.isDestroyed) continue;
        
        var selecionados = [];
        var sm = g.getSelectionModel ? g.getSelectionModel() : null;
        var store = g.getStore ? g.getStore() : null;
        var view = g.getView ? g.getView() : null;
        var dom = extrairDom(g);

        // 1. SelectionModel getSelection()
        if (sm && typeof sm.getSelection === 'function') {
            try {
                var s = sm.getSelection() || [];
                if (s.length > 0) {
                    selecionados = s.slice();
                }
            } catch(e) {}
        }

        // 2. SelectionModel selected.items / getRange()
        if (selecionados.length === 0 && sm && sm.selected) {
            try {
                if (typeof sm.selected.getRange === 'function') {
                    var sRange = sm.selected.getRange() || [];
                    if (sRange.length > 0) selecionados = sRange.slice();
                } else if (Array.isArray(sm.selected.items) && sm.selected.items.length > 0) {
                    selecionados = sm.selected.items.slice();
                }
            } catch(e) {}
        }

        // 3. Cabeçalho "Marcar Todos" ativo (.x-grid-hd-checker-on)
        if (selecionados.length === 0 && dom && store) {
            try {
                var hdChecker = dom.querySelector('.x-grid-hd-checker-on');
                if (hdChecker && typeof store.getRange === 'function') {
                    var todos = store.getRange() || [];
                    if (todos.length > 0) {
                        selecionados = todos.slice();
                    }
                }
            } catch(e) {}
        }

        // 4. Linhas selecionadas no DOM (.x-grid-row-selected)
        if (selecionados.length === 0 && dom && (view || store)) {
            try {
                var trs = dom.querySelectorAll('tr.x-grid-row-selected, tr.x-grid-row.x-grid-row-selected');
                if (!trs || trs.length === 0) {
                    trs = dom.querySelectorAll('tr.x-grid-row:has(.x-grid-row-checker-on)');
                }
                trs.forEach(function(tr) {
                    var rec = null;
                    if (view && typeof view.getRecord === 'function') {
                        try { rec = view.getRecord(tr); } catch(e) {}
                    }
                    if (!rec && view && typeof view.indexOf === 'function' && store) {
                        try {
                            var idx = view.indexOf(tr);
                            if (idx >= 0) rec = store.getAt(idx);
                        } catch(e) {}
                    }
                    if (rec && selecionados.indexOf(rec) === -1) {
                        selecionados.push(rec);
                    }
                });
            } catch(e) {}
        }

        if (selecionados.length > 0) {
            return { grid: g, records: selecionados };
        }
    }

    var gridVisivel = candidatos[0] || null;
    return { grid: gridVisivel, records: [] };
}

// --------------------------------------------------------------------------
// 5. Lógica de Finalização Individual e em Lote (com Confirmação)
// --------------------------------------------------------------------------

function executarFinalizacaoIndividual(record, grid) {
    if (!record) return;

    var numDoc = (record.get && record.get('NumeroCompletoDocumento')) || 
                 (record.get && record.get('NumeroDoDocumento') ? ('ORP ' + record.get('NumeroDoDocumento')) : '') || 
                 (record.data && record.data.NumeroCompletoDocumento) || 
                 'Ordem de Produção';

    var motivoPadrao = sessionStorage.getItem('MOTIVO_PADRAO_OP') || localStorage.getItem('MOTIVO_PADRAO_OP') || '55';

    // Se o xtype LookupDeMotivo estiver registrado no ExtJS, utiliza o lookup nativo do ERP
    var temLookupMotivo = !!(window.Ext && window.Ext.ClassManager && (
        window.Ext.ClassManager.getByAlias('widget.LookupDeMotivo') || 
        window.Ext.ClassManager.get('GMF.view.controlesEspecializados.Lookup.LookupDeMotivo')
    ));

    var campoItem = temLookupMotivo ? {
        name: "lkMotivo",
        itemid: "lkMotivo",
        fieldLabel: "Motivo",
        allowBlank: false,
        xtype: "LookupDeMotivo",
        campoBind: "codigoMotivo",
        labelWidth: 80,
        value: motivoPadrao
    } : {
        xtype: 'textfield',
        itemid: 'lkMotivo',
        fieldLabel: 'Motivo',
        allowBlank: false,
        value: motivoPadrao,
        labelWidth: 80
    };

    var win = Ext.create('Ext.window.Window', {
        title: "Controle de Produção",
        height: 110,
        width: 320,
        bodyPadding: 8,
        modal: true,
        draggable: true,
        resizable: false,
        items: [campoItem],
        buttons: [
            {
                text: "Finalizar",
                cls: 'ag-btn-extjs',
                handler: function() {
                    var campo = win.down("[itemid=lkMotivo]");
                    var mot = campo ? (campo.getValue ? campo.getValue() : campo.value) : motivoPadrao;
                    if (!mot) {
                        Ext.Msg.alert('Atenção', 'Informe o código do motivo.');
                        return;
                    }
                    sessionStorage.setItem('MOTIVO_PADRAO_OP', String(mot));
                    localStorage.setItem('MOTIVO_PADRAO_OP', String(mot));
                    win.close();

                    var mask = Ext.Msg.show({
                        title: "Finalização de Produção",
                        msg: "O sistema está trabalhando, por favor aguarde ...",
                        wait: true,
                        icon: Ext.MessageBox.INFO
                    });

                    var payload = Ext.apply({}, record.data || record);
                    payload.CodigoDoMotivo = mot;

                    Ext.Ajax.request({
                        timeout: 600000,
                        url: "PainelDeControleDeProducao/FinalizarProducao",
                        method: "POST",
                        params: Ext.encode(payload),
                        headers: { "Content-Type": "application/json" },
                        success: function() {
                            mask.close();
                            if (record.set) {
                                record.set('Autorizado', true);
                                record.set('Estagio', 107);
                                record.set('EstagioProducao', 'ORP Finalizada');
                                record.commit();
                            }
                            if (grid && grid.getView && grid.getView().refresh) {
                                try { grid.getView().refresh(); } catch(e) {}
                            }
                            if (window.GMF && window.GMF.servico && window.GMF.servico.Util && window.GMF.servico.Util.Funcoes && window.GMF.servico.Util.Funcoes.customMessageBox) {
                                window.GMF.servico.Util.Funcoes.customMessageBox("Controle de Produção", "Produção finalizada com sucesso.", Ext.MessageBox.INFO);
                            } else {
                                mostrarToastNotificacao('' + numDoc + ' finalizada com sucesso!');
                            }
                        },
                        failure: function() {
                            mask.close();
                            if (record.set) {
                                record.set('EstagioProducao', 'Erro ao finalizar');
                            }
                            Ext.Msg.alert('Erro', 'Não foi possível finalizar a ' + numDoc + '. Verifique se a ordem possui dependências.');
                        }
                    });
                }
            },
            {
                text: "Cancelar",
                cls: 'ag-btn-extjs',
                handler: function() {
                    win.close();
                }
            }
        ]
    });

    win.show();
}

// Janela de Confirmação para Finalização em Lote (Segurança)
function mostrarJanelaConfirmacaoLote(selecionadas, grid, motivoPadrao) {
    var motivoFinal = motivoPadrao || '55';
    var qtd = selecionadas.length;
    
    var resumoOrdens = selecionadas.slice(0, 8).map(function(r) {
        var num = (r.get && r.get('NumeroCompletoDocumento')) || ('ORP ' + (r.get ? r.get('NumeroDoDocumento') : ''));
        var desc = (r.get && r.get('DescricaoProduto')) || (r.get && r.get('IDRefProduto')) || '';
        return '• <b>' + Ext.String.htmlEncode(num) + '</b> - ' + Ext.String.htmlEncode(desc);
    }).join('<br>');
    
    if (qtd > 8) {
        resumoOrdens += '<br><i>... e mais ' + (qtd - 8) + ' ordem(ns) selecionada(s).</i>';
    }

    var win = Ext.create('Ext.window.Window', {
        title: 'Confirmação de Finalização em Lote',
        width: 490,
        height: 380,
        modal: true,
        resizable: false,
        draggable: true,
        bodyPadding: 16,
        layout: 'vbox',
        items: [
            {
                xtype: 'component',
                html: '<div style="font-size: 13px; font-family: tahoma, arial, sans-serif; margin-bottom: 10px; color: #15428b; font-weight: bold;">' +
                      'Você está prestes a finalizar <b>' + qtd + ' ordem(ns) de produção</b> selecionada(s).' +
                      '</div>' +
                      '<div style="background: #ffffff; padding: 10px; border-radius: 3px; font-family: tahoma, arial, sans-serif; font-size: 11px; max-height: 120px; overflow-y: auto; margin-bottom: 14px; border: 1px solid #a3bde3; width: 100%; box-sizing: border-box; line-height: 18px;">' +
                      resumoOrdens +
                      '</div>'
            },
            {
                xtype: 'textfield',
                fieldLabel: 'Código do Motivo',
                labelWidth: 120,
                value: motivoFinal,
                itemId: 'txtMotivoLote',
                width: 250,
                allowBlank: false
            },
            {
                xtype: 'component',
                html: '<div style="font-size: 11px; font-family: tahoma, arial, sans-serif; color: #555555; margin-top: 4px;">' +
                      'Por padrão é utilizado o motivo <b>55</b> exigido pelo sistema ERP.' +
                      '</div>'
            }
        ],
        buttons: [
            {
                text: 'Cancelar',
                cls: 'ag-btn-extjs',
                handler: function() {
                    win.close();
                }
            },
            {
                text: 'Finalizar ' + qtd + ' Ordens',
                iconCls: 'finalizar',
                cls: 'ag-btn-extjs',
                handler: function() {
                    var campoMotivo = win.down('#txtMotivoLote');
                    var mot = (campoMotivo ? campoMotivo.getValue() : '').trim() || '55';
                    win.close();
                    executarFinalizacaoEmLote(selecionadas, grid, mot);
                }
            }
        ]
    });
    
    win.show();
}

function executarFinalizacaoEmLote(selecionadas, grid, motivo) {
    var total = selecionadas.length;
    var concluidas = 0;
    var erros = 0;
    
    var pbar = Ext.Msg.progress('Finalizando em Lote', 'Iniciando finalização...', '0%');
    var index = 0;

    function processarProxima() {
        if (index >= total) {
            pbar.close();
            limparMascarasOrfas();
            
            var msg = '<b>' + concluidas + '</b> ordem(ns) de produção finalizada(s) com sucesso com o motivo ' + motivo + '!';
            if (erros > 0) {
                msg += '<br><br><span style="color: #ef4444; font-weight: bold;">' + erros + ' ordem(ns) não puderam ser finalizadas (verifique dependências).</span>';
            }
            Ext.Msg.alert('Concluído', msg);
            
            if (grid && grid.getSelectionModel && grid.getSelectionModel().deselectAll) {
                grid.getSelectionModel().deselectAll();
            }
            if (typeof desmarcarCabecalhoSelecaoGrid === 'function') {
                desmarcarCabecalhoSelecaoGrid(grid);
            }
            return;
        }
        
        var record = selecionadas[index];
        index++;
        
        var percent = index / total;
        var num = (record.get && record.get('NumeroCompletoDocumento')) || ('ORP ' + (record.get ? record.get('NumeroDoDocumento') : '')) || ('Item ' + index);
        pbar.updateProgress(percent, 'Finalizando (' + index + ' de ' + total + '): ' + num);
        
        var payload = Ext.apply({}, record.data);
        payload.CodigoDoMotivo = motivo;
        
        Ext.Ajax.request({
            timeout: 60000,
            url: 'PainelDeControleDeProducao/FinalizarProducao',
            method: 'POST',
            params: Ext.encode(payload),
            headers: { 'Content-Type': 'application/json' },
            success: function() {
                concluidas++;
                if (record.set) {
                    record.set('Autorizado', true);
                    record.set('Estagio', 107);
                    record.set('EstagioProducao', 'ORP Finalizada');
                    record.commit();
                }
                setTimeout(processarProxima, 80);
            },
            failure: function() {
                erros++;
                if (record.set) {
                    record.set('EstagioProducao', 'Erro ao finalizar');
                }
                setTimeout(processarProxima, 80);
            }
        });
    }
    
    processarProxima();
}

function dispararFluxoFinalizacaoLote() {
    var resultado = obterRegistrosSelecionadosGeral();
    var gridAlvo = resultado.grid || obterGridProducaoAtivo();
    var selecionadas = resultado.records || [];
    
    console.info('[ERP Optimizer] OPs selecionadas encontradas:', selecionadas.length);
    
    if (selecionadas.length === 0) {
        if (window.Ext && window.Ext.Msg) {
            Ext.Msg.alert('Atenção', 'Nenhuma Ordem de Produção selecionada.<br><br>Por favor, marque as caixinhas de seleção na coluna à esquerda da tabela.');
        } else {
            alert('Nenhuma Ordem de Produção selecionada.');
        }
        return;
    }
    
    var pendentes = selecionadas.filter(function(r) {
        var est = (r.get && typeof r.get === 'function') ? r.get('Estagio') : (r.data ? r.data.Estagio : r.Estagio);
        var estDesc = (r.get && typeof r.get === 'function') ? r.get('EstagioProducao') : (r.data ? r.data.EstagioProducao : r.EstagioProducao);
        if (est == 107 || est == '107' || estDesc == 'ORP Finalizada' || estDesc == 'Finalizada') {
            return false;
        }
        return true;
    });
    
    if (pendentes.length === 0) {
        if (window.Ext && window.Ext.Msg) {
            Ext.Msg.alert('Aviso', 'Todas as ' + selecionadas.length + ' ordens selecionadas já estão finalizadas.');
        }
        return;
    }
    
    var motivo = sessionStorage.getItem('MOTIVO_PADRAO_OP') || localStorage.getItem('MOTIVO_PADRAO_OP') || '55';
    mostrarJanelaConfirmacaoLote(pendentes, gridAlvo, motivo);
}

// --------------------------------------------------------------------------
// 6. Preenchimento Automático das Datas de Produção (01/01/2020 a 01/01/2030)
// --------------------------------------------------------------------------

function preencherDatasPadraoProducao() {
    if (!window.Ext) return;

    try {
        var dtIniValor = new Date(2020, 0, 1); // 01/01/2020
        var dtFimValor = new Date(2030, 0, 1); // 01/01/2030
        var dtIniStr = '01/01/2020';
        var dtFimStr = '01/01/2030';

        // 1. Preenchimento via ComponentQuery do ExtJS
        if (window.Ext.ComponentQuery) {
            var dtIniFields = window.Ext.ComponentQuery.query('[itemid=txtDataInicialPainelControleProducao]') || [];
            var dtFimFields = window.Ext.ComponentQuery.query('[itemid=txtDataFinalPainelControleProducao]') || [];

            dtIniFields.forEach(function(field) {
                if (field && !field.isDestroyed) {
                    var val = field.getValue();
                    var rawVal = field.getRawValue ? field.getRawValue() : '';
                    if (!field._dataAutoPreenchida || (!val && !rawVal)) {
                        field.setValue(dtIniValor);
                        if (field.setRawValue) field.setRawValue(dtIniStr);
                        if (field.validate) field.validate();
                        field._dataAutoPreenchida = true;
                    }
                }
            });

            dtFimFields.forEach(function(field) {
                if (field && !field.isDestroyed) {
                    var val = field.getValue();
                    var rawVal = field.getRawValue ? field.getRawValue() : '';
                    if (!field._dataAutoPreenchida || (!val && !rawVal)) {
                        field.setValue(dtFimValor);
                        if (field.setRawValue) field.setRawValue(dtFimStr);
                        if (field.validate) field.validate();
                        field._dataAutoPreenchida = true;
                    }
                }
            });
        }

        // 2. Fallback via DOM direto em inputs
        var inputIni = document.querySelector('input[name="txtDataInicialPainelControleProducao"]') || 
                       document.querySelector('[itemid="txtDataInicialPainelControleProducao"] input') ||
                       document.querySelector('input[placeholder*="Data inicial"]');
        if (inputIni && (!inputIni.value || inputIni.value.trim() === '')) {
            inputIni.value = dtIniStr;
            inputIni.dispatchEvent(new Event('input', { bubbles: true }));
            inputIni.dispatchEvent(new Event('change', { bubbles: true }));
        }

        var inputFim = document.querySelector('input[name="txtDataFinalPainelControleProducao"]') || 
                       document.querySelector('[itemid="txtDataFinalPainelControleProducao"] input') ||
                       document.querySelector('input[placeholder*="Data final"]');
        if (inputFim && (!inputFim.value || inputFim.value.trim() === '')) {
            inputFim.value = dtFimStr;
            inputFim.dispatchEvent(new Event('input', { bubbles: true }));
            inputFim.dispatchEvent(new Event('change', { bubbles: true }));
        }
    } catch(e) {}
}

// --------------------------------------------------------------------------
// 6.1 Alternância de Tipo de Movimento (I507 / I516) e Preenchimento Automático
// --------------------------------------------------------------------------

function obterCodigoTMVAtual(lkTMV) {
    // 1. Prioridade: estado explicitamente definido nesta sessão para o componente
    if (lkTMV && lkTMV._tmvUsuarioAlternado) {
        return String(lkTMV._tmvUsuarioAlternado).trim().toUpperCase();
    }

    // 2. Prioridade: atributo do botão existente no DOM
    var btnExistente = document.querySelector('.ag-btn-toggle-tmv');
    if (btnExistente) {
        var attr = btnExistente.getAttribute('data-atual');
        if (attr === 'I516' || attr === 'I507') return attr;
    }

    // 3. Prioridade: valor no input visível do DOM
    var domInput = document.querySelector('[itemid="lkTMVManutencaoDatas"] input') || 
                   document.querySelector('input[name="IdDoTipoDeMovimento"]') ||
                   document.querySelector('input[name*="TipoDeMovimento"]');
    if (domInput && domInput.value) {
        var vDom = String(domInput.value).trim().toUpperCase();
        if (vDom.indexOf('I516') !== -1) return 'I516';
        if (vDom.indexOf('I507') !== -1) return 'I507';
    }

    // 4. Prioridade: componentes internos do ExtJS
    if (lkTMV && lkTMV.down) {
        var cp = lkTMV.down('[itemid=campoDePesquisa]') || lkTMV.down('campoDePesquisa');
        if (cp) {
            var vCp = cp.getValue ? cp.getValue() : (cp.getRawValue ? cp.getRawValue() : '');
            vCp = String(vCp || '').trim().toUpperCase();
            if (vCp.indexOf('I516') !== -1) return 'I516';
            if (vCp.indexOf('I507') !== -1) return 'I507';
        }
        var txtId = lkTMV.down('[itemid=txtLookupId]');
        if (txtId) {
            var vId = txtId.getValue ? txtId.getValue() : (txtId.getRawValue ? txtId.getRawValue() : '');
            vId = String(vId || '').trim().toUpperCase();
            if (vId.indexOf('I516') !== -1) return 'I516';
            if (vId.indexOf('I507') !== -1) return 'I507';
        }
    }

    // 5. Prioridade: valor salvo na sessão
    var salvo = sessionStorage.getItem('TMV_PADRAO_MANUTENCAO') || localStorage.getItem('TMV_PADRAO_MANUTENCAO');
    if (salvo) {
        var vSalvo = String(salvo).trim().toUpperCase();
        if (vSalvo.indexOf('I516') !== -1) return 'I516';
        if (vSalvo.indexOf('I507') !== -1) return 'I507';
    }

    return 'I507';
}

function definirValorTMV(lkTMV, codigo) {
    if (!codigo) return;
    codigo = String(codigo).trim().toUpperCase();

    try {
        if ((!lkTMV || lkTMV.isDestroyed) && window.Ext && window.Ext.ComponentQuery) {
            var lks = window.Ext.ComponentQuery.query('[itemid=lkTMVManutencaoDatas]') || [];
            if (lks[0] && !lks[0].isDestroyed) lkTMV = lks[0];
        }

        if (lkTMV) {
            lkTMV._tmvUsuarioAlternado = codigo;
            lkTMV._tmvAutoPreenchido = true;
        }

        sessionStorage.setItem('TMV_PADRAO_MANUTENCAO', codigo);
        localStorage.setItem('TMV_PADRAO_MANUTENCAO', codigo);

        // 1. Atualiza componentes ExtJS
        if (lkTMV && !lkTMV.isDestroyed) {
            var txtId = lkTMV.down ? lkTMV.down('[itemid=txtLookupId]') : null;
            var cp = lkTMV.down ? (lkTMV.down('[itemid=campoDePesquisa]') || lkTMV.down('campoDePesquisa')) : null;

            if (txtId && typeof txtId.setValue === 'function') {
                try { txtId.setValue(codigo); } catch(e) {}
                if (txtId.inputEl && txtId.inputEl.dom) txtId.inputEl.dom.value = codigo;
            }

            if (typeof lkTMV.setValue === 'function') {
                try { lkTMV.setValue(codigo); } catch(e) {}
            }
            if (lkTMV.inputEl && lkTMV.inputEl.dom) {
                lkTMV.inputEl.dom.value = codigo;
            }

            if (cp) {
                try {
                    if (typeof cp.setValue === 'function') cp.setValue(codigo);
                    if (typeof cp.setRawValue === 'function') cp.setRawValue(codigo);
                } catch(e) {}
                if (cp.inputEl && cp.inputEl.dom) {
                    cp.inputEl.dom.value = codigo;
                    cp.inputEl.dom.dispatchEvent(new Event('input', { bubbles: true }));
                    cp.inputEl.dom.dispatchEvent(new Event('change', { bubbles: true }));
                }
                if (typeof cp.validate === 'function') cp.validate();
            }

            if (typeof lkTMV.validate === 'function') lkTMV.validate();
        }

        // 2. Atualiza inputs correspondentes no DOM
        var domInputs = document.querySelectorAll('[itemid="lkTMVManutencaoDatas"] input, input[name="IdDoTipoDeMovimento"], input[name*="TipoDeMovimento"]');
        domInputs.forEach(function(inp) {
            if (inp && inp.type !== 'hidden') {
                inp.value = codigo;
                inp.dispatchEvent(new Event('input', { bubbles: true }));
                inp.dispatchEvent(new Event('change', { bubbles: true }));
            } else if (inp && inp.type === 'hidden') {
                inp.value = codigo;
            }
        });

        // 3. Atualiza o único botão no DOM
        atualizarBotaoAlternarTMV(lkTMV, codigo);

        // 4. Feedback visual
        mostrarToastNotificacao('Tipo de Movimento alternado para <b>' + codigo + '</b>');
    } catch(e) {
        console.warn('[ERP Optimizer] Erro ao definir TMV:', e);
    }
}

function alternarValorTMV(lkTMV) {
    try {
        var atual = obterCodigoTMVAtual(lkTMV);
        var novoCodigo = (atual === 'I516') ? 'I507' : 'I516';
        definirValorTMV(lkTMV, novoCodigo);
    } catch(e) {
        console.warn('[ERP Optimizer] Erro ao alternar TMV:', e);
    }
}

function obterBodyDomTMV(lkTMV) {
    if (!lkTMV) return null;
    try {
        if (lkTMV.bodyEl) {
            if (lkTMV.bodyEl.dom && lkTMV.bodyEl.dom.nodeType) return lkTMV.bodyEl.dom;
            if (lkTMV.bodyEl.nodeType) return lkTMV.bodyEl;
        }
        var domCmp = extrairDom(lkTMV);
        if (domCmp) {
            var b = domCmp.querySelector ? (domCmp.querySelector('.x-form-item-body') || domCmp) : domCmp;
            if (b) return b;
        }
    } catch(e) {}
    return null;
}

function atualizarBotaoAlternarTMV(lkTMV, codigoAtual) {
    try {
        var codigo = codigoAtual || obterCodigoTMVAtual(lkTMV);
        var is516 = String(codigo).toUpperCase().indexOf('I516') !== -1;
        var proximo = is516 ? 'I507' : 'I516';
        var textoAtual = is516 ? 'I516' : 'I507';

        var botoes = document.querySelectorAll('.ag-btn-toggle-tmv');
        if (botoes.length === 0) return;

        // Se houver mais de um botão, remove todos os duplicados imediatamente
        for (var i = 1; i < botoes.length; i++) {
            botoes[i].remove();
        }

        var btn = botoes[0];
        btn.innerHTML = '⇄ Alternar para ' + proximo;
        btn.title = 'Tipo de Movimento atual: ' + textoAtual + '. Clique para alternar para ' + proximo + '.';
        btn.setAttribute('data-atual', textoAtual);
        btn.setAttribute('data-proximo', proximo);
    } catch(e) {}
}

function garantirBotaoAlternarTMV(lkTMV) {
    try {
        // 1. Limpeza rigorosa: se já houver mais de um botão no documento, remove os excedentes
        var botoesExistentes = document.querySelectorAll('.ag-btn-toggle-tmv');
        if (botoesExistentes.length > 1) {
            for (var i = 1; i < botoesExistentes.length; i++) {
                botoesExistentes[i].remove();
            }
        }

        // Se já existe exatamente 1 botão no documento, apenas atualiza seu texto/estado e encerra
        if (botoesExistentes.length === 1) {
            atualizarBotaoAlternarTMV(lkTMV);
            return;
        }

        // 2. Se lkTMV não foi fornecido, tenta localizá-lo via ExtJS
        if ((!lkTMV || lkTMV.isDestroyed) && window.Ext && window.Ext.ComponentQuery) {
            var lks = window.Ext.ComponentQuery.query('[itemid=lkTMVManutencaoDatas]') || [];
            if (lks[0] && !lks[0].isDestroyed) lkTMV = lks[0];
        }

        // 3. Localiza o elemento container alvo no DOM
        var bodyDom = null;
        if (lkTMV && !lkTMV.isDestroyed) {
            bodyDom = obterBodyDomTMV(lkTMV);
        }

        if (!bodyDom) {
            var domInput = document.querySelector('[itemid="lkTMVManutencaoDatas"] input') || 
                           document.querySelector('input[name="IdDoTipoDeMovimento"]') ||
                           document.querySelector('input[name*="TipoDeMovimento"]');
            if (domInput) {
                var containerParent = domInput.closest ? domInput.closest('[itemid="lkTMVManutencaoDatas"]') : null;
                if (containerParent) {
                    bodyDom = containerParent.querySelector('.x-form-item-body') || containerParent;
                } else {
                    bodyDom = (domInput.closest && domInput.closest('.x-form-item-body')) || domInput.parentElement;
                }
            }
        }

        if (!bodyDom) {
            if (lkTMV && typeof lkTMV.on === 'function' && !lkTMV._agHookedRenderTMV) {
                lkTMV.on('afterrender', function() {
                    garantirBotaoAlternarTMV(lkTMV);
                }, null, { single: true });
                lkTMV._agHookedRenderTMV = true;
            }
            return;
        }

        // 4. Ajusta estilo do container para alinhamento horizontal
        bodyDom.style.display = 'flex';
        bodyDom.style.alignItems = 'center';
        bodyDom.style.whiteSpace = 'nowrap';

        var cp = (lkTMV && lkTMV.down && typeof lkTMV.down === 'function') ? (lkTMV.down('[itemid=campoDePesquisa]') || lkTMV.down('campoDePesquisa')) : null;
        if (cp) {
            var cpDom = extrairDom(cp);
            if (cpDom && cpDom.style) {
                cpDom.style.maxWidth = 'calc(100% - 165px)';
                cpDom.style.display = 'inline-block';
                cpDom.style.verticalAlign = 'middle';
            }
        } else {
            var wrap = bodyDom.querySelector('.x-form-trigger-wrap');
            if (wrap && wrap.style) {
                wrap.style.maxWidth = 'calc(100% - 165px)';
                wrap.style.display = 'inline-block';
                wrap.style.verticalAlign = 'middle';
            }
        }

        // 5. Cria o único botão de alternância
        var codigoAtual = obterCodigoTMVAtual(lkTMV);
        var is516 = (codigoAtual === 'I516');
        var proximo = is516 ? 'I507' : 'I516';

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ag-btn-toggle-tmv';
        btn.innerHTML = '⇄ Alternar para ' + proximo;
        btn.title = 'Tipo de Movimento atual: ' + codigoAtual + '. Clique para alternar para ' + proximo + '.';
        btn.setAttribute('data-atual', codigoAtual);
        btn.setAttribute('data-proximo', proximo);

        btn.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            alternarValorTMV(lkTMV);
        });

        bodyDom.appendChild(btn);
    } catch(e) {
        console.warn('[ERP Optimizer] Erro ao garantir botão alternar TMV:', e);
    }
}

function preencherDatasPadraoManutencaoDeDatas() {
    if (!window.Ext) return;

    try {
        var dtIniValor = new Date(2020, 0, 1); // 01/01/2020
        dtIniValor.setHours(0, 0, 0, 0);
        var dtFimValor = new Date(2030, 0, 1); // 01/01/2030
        dtFimValor.setHours(0, 0, 0, 0);
        var dtIniStr = '01/01/2020';
        var dtFimStr = '01/01/2030';

        // 1. Preenchimento via ComponentQuery do ExtJS
        if (window.Ext.ComponentQuery) {
            var dtIniFields = window.Ext.ComponentQuery.query('[itemid=txtDataInicialManutencaoDedatas]') || [];
            var dtFimFields = window.Ext.ComponentQuery.query('[itemid=txtDataFinalManutencaoDedatas]') || [];

            dtIniFields.forEach(function(field) {
                if (field && !field.isDestroyed) {
                    var val = field.getValue ? field.getValue() : null;
                    var rawVal = field.getRawValue ? field.getRawValue() : '';
                    if (!field._dataAutoPreenchida || (!val && !rawVal)) {
                        try {
                            if (typeof field.setValue === 'function') field.setValue(dtIniValor);
                            if (typeof field.setRawValue === 'function') field.setRawValue(dtIniStr);
                            if (field.inputEl && field.inputEl.dom) field.inputEl.dom.value = dtIniStr;
                            if (typeof field.validate === 'function') field.validate();
                            field._dataAutoPreenchida = true;
                        } catch(e) {}
                    }
                }
            });

            dtFimFields.forEach(function(field) {
                if (field && !field.isDestroyed) {
                    var val = field.getValue ? field.getValue() : null;
                    var rawVal = field.getRawValue ? field.getRawValue() : '';
                    if (!field._dataAutoPreenchida || (!val && !rawVal)) {
                        try {
                            if (typeof field.setValue === 'function') field.setValue(dtFimValor);
                            if (typeof field.setRawValue === 'function') field.setRawValue(dtFimStr);
                            if (field.inputEl && field.inputEl.dom) field.inputEl.dom.value = dtFimStr;
                            if (typeof field.validate === 'function') field.validate();
                            field._dataAutoPreenchida = true;
                        } catch(e) {}
                    }
                }
            });

            // Varre também pelo formulário EditViewDeParametrosManutencaoDeDatas
            var formsParam = window.Ext.ComponentQuery.query('EditViewDeParametrosManutencaoDeDatas') || [];
            formsParam.forEach(function(form) {
                if (form && !form.isDestroyed) {
                    // Preenche Perfil TMV (VDA0601) se vazio para habilitar o campo de Tipo de Movimento
                    var cboPerfil = form.down ? form.down('[itemid=cboPerfilTMVManutencao]') : null;
                    if (cboPerfil && !cboPerfil.isDestroyed) {
                        var valPerfil = cboPerfil.getValue ? cboPerfil.getValue() : null;
                        if (!valPerfil) {
                            try {
                                if (typeof cboPerfil.setValue === 'function') cboPerfil.setValue('VDA0601');
                            } catch(e) {}
                        }
                    }

                    // Preenche Tipo de Movimento (I507 por padrão, ou mantém o alternado pelo usuário)
                    var lkTMV = form.down ? (form.down('[itemid=lkTMVManutencaoDatas]') || form.down('[name=IdDoTipoDeMovimento]')) : null;
                    if (lkTMV && !lkTMV.isDestroyed) {
                        var valTMV = lkTMV.getValue ? lkTMV.getValue() : null;
                        var rawTMV = lkTMV.getRawValue ? lkTMV.getRawValue() : '';
                        if (!lkTMV._tmvAutoPreenchido && (!valTMV && !rawTMV)) {
                            try {
                                if (lkTMV.hidden && typeof lkTMV.show === 'function') lkTMV.show();
                                var valorPadrao = lkTMV._tmvUsuarioAlternado || sessionStorage.getItem('TMV_PADRAO_MANUTENCAO') || localStorage.getItem('TMV_PADRAO_MANUTENCAO') || 'I507';
                                if (typeof lkTMV.setValue === 'function') lkTMV.setValue(valorPadrao);
                                if (typeof lkTMV.setRawValue === 'function') lkTMV.setRawValue(valorPadrao);
                                var cp = lkTMV.down ? (lkTMV.down('[itemid=campoDePesquisa]') || lkTMV.down('campoDePesquisa')) : null;
                                if (cp) {
                                    if (typeof cp.setValue === 'function') cp.setValue(valorPadrao);
                                    if (typeof cp.setRawValue === 'function') cp.setRawValue(valorPadrao);
                                    if (cp.inputEl && cp.inputEl.dom) cp.inputEl.dom.value = valorPadrao;
                                }
                                if (lkTMV.inputEl && lkTMV.inputEl.dom) lkTMV.inputEl.dom.value = valorPadrao;
                                if (typeof lkTMV.validate === 'function') lkTMV.validate();
                                lkTMV._tmvAutoPreenchido = true;
                            } catch(e) {}
                        }
                        garantirBotaoAlternarTMV(lkTMV);
                    }

                    var cIni = form.down ? (form.down('[itemid=txtDataInicialManutencaoDedatas]') || form.down('[name=DataInicial]')) : null;
                    var cFim = form.down ? (form.down('[itemid=txtDataFinalManutencaoDedatas]') || form.down('[name=DataFinal]')) : null;
                    if (cIni && !cIni.isDestroyed && (!cIni.getValue() && !(cIni.getRawValue && cIni.getRawValue()))) {
                        try {
                            if (typeof cIni.setValue === 'function') cIni.setValue(dtIniValor);
                            if (typeof cIni.setRawValue === 'function') cIni.setRawValue(dtIniStr);
                            if (cIni.inputEl && cIni.inputEl.dom) cIni.inputEl.dom.value = dtIniStr;
                            if (typeof cIni.validate === 'function') cIni.validate();
                            cIni._dataAutoPreenchida = true;
                        } catch(e) {}
                    }
                    if (cFim && !cFim.isDestroyed && (!cFim.getValue() && !(cFim.getRawValue && cFim.getRawValue()))) {
                        try {
                            if (typeof cFim.setValue === 'function') cFim.setValue(dtFimValor);
                            if (typeof cFim.setRawValue === 'function') cFim.setRawValue(dtFimStr);
                            if (cFim.inputEl && cFim.inputEl.dom) cFim.inputEl.dom.value = dtFimStr;
                            if (typeof cFim.validate === 'function') cFim.validate();
                            cFim._dataAutoPreenchida = true;
                        } catch(e) {}
                    }
                }
            });

            // Preenchimento via ComponentQuery direto no lkTMVManutencaoDatas
            var lkTMVFields = window.Ext.ComponentQuery.query('[itemid=lkTMVManutencaoDatas]') || [];
            lkTMVFields.forEach(function(lk) {
                if (lk && !lk.isDestroyed) {
                    var v = lk.getValue ? lk.getValue() : null;
                    var rv = lk.getRawValue ? lk.getRawValue() : '';
                    if (!lk._tmvAutoPreenchido && (!v && !rv)) {
                        try {
                            if (lk.hidden && typeof lk.show === 'function') lk.show();
                            var valorPadrao2 = lk._tmvUsuarioAlternado || sessionStorage.getItem('TMV_PADRAO_MANUTENCAO') || localStorage.getItem('TMV_PADRAO_MANUTENCAO') || 'I507';
                            if (typeof lk.setValue === 'function') lk.setValue(valorPadrao2);
                            if (typeof lk.setRawValue === 'function') lk.setRawValue(valorPadrao2);
                            var cp2 = lk.down ? (lk.down('[itemid=campoDePesquisa]') || lk.down('campoDePesquisa')) : null;
                            if (cp2) {
                                if (typeof cp2.setValue === 'function') cp2.setValue(valorPadrao2);
                                if (typeof cp2.setRawValue === 'function') cp2.setRawValue(valorPadrao2);
                                if (cp2.inputEl && cp2.inputEl.dom) cp2.inputEl.dom.value = valorPadrao2;
                            }
                            if (lk.inputEl && lk.inputEl.dom) lk.inputEl.dom.value = valorPadrao2;
                            if (typeof lk.validate === 'function') lk.validate();
                            lk._tmvAutoPreenchido = true;
                        } catch(e) {}
                    }
                    garantirBotaoAlternarTMV(lk);
                }
            });
        }

        // 2. Fallback via DOM direto em inputs
        var inputTmv = document.querySelector('[itemid="lkTMVManutencaoDatas"] input') || 
                       document.querySelector('input[name="IdDoTipoDeMovimento"]');
        if (inputTmv) {
            var valorPadraoDom = sessionStorage.getItem('TMV_PADRAO_MANUTENCAO') || localStorage.getItem('TMV_PADRAO_MANUTENCAO') || 'I507';
            if (!inputTmv.value || inputTmv.value.trim() === '') {
                inputTmv.value = valorPadraoDom;
                inputTmv.dispatchEvent(new Event('input', { bubbles: true }));
                inputTmv.dispatchEvent(new Event('change', { bubbles: true }));
            }
            garantirBotaoAlternarTMV(null);
        }

        var inputIni = document.querySelector('input[name="DataInicial"]') || 
                       document.querySelector('[itemid="txtDataInicialManutencaoDedatas"] input');
        if (inputIni && (!inputIni.value || inputIni.value.trim() === '')) {
            inputIni.value = dtIniStr;
            inputIni.dispatchEvent(new Event('input', { bubbles: true }));
            inputIni.dispatchEvent(new Event('change', { bubbles: true }));
        }

        var inputFim = document.querySelector('input[name="DataFinal"]') || 
                       document.querySelector('[itemid="txtDataFinalManutencaoDedatas"] input');
        if (inputFim && (!inputFim.value || inputFim.value.trim() === '')) {
            inputFim.value = dtFimStr;
            inputFim.dispatchEvent(new Event('input', { bubbles: true }));
            inputFim.dispatchEvent(new Event('change', { bubbles: true }));
        }
    } catch(e) {}
}

// --------------------------------------------------------------------------
// 6.2 Configuração da Seleção de Itens da Manutenção de Datas
// --------------------------------------------------------------------------

function isGridSelecaoManutencaoDatas(grid) {
    if (!grid || grid.isDestroyed) return false;
    try {
        var itemId = String(grid.itemId || grid.itemid || '').toLowerCase();
        if (itemId === 'listadedocumentosparamanutencaodedatas') return true;

        var xtype = String(grid.xtype || '').toLowerCase();
        if (xtype.indexOf('listviewdeselecaodedocumentosparamanutencaodedatas') !== -1) return true;

        var cls = String(grid.$className || '');
        if (cls.indexOf('ListViewDeSelecaoDeDocumentosParaManutencaoDeDatas') !== -1) return true;

        if (grid.store) {
            var sCls = String(grid.store.$className || '');
            if (sCls.indexOf('StoreDeDocumentosParaManutencaoDeDatas') !== -1) return true;
            if (grid.store.proxy && grid.store.proxy.url && grid.store.proxy.url.indexOf('ManutencaoDeDatas/Listar') !== -1) return true;
        }

        var headerCt = grid.headerCt || (grid.getView && grid.getView().headerCt);
        if (headerCt && typeof headerCt.getGridColumns === 'function') {
            var cols = headerCt.getGridColumns() || [];
            var temDoc = false, temAux = false, temPrev = false;
            for (var i = 0; i < cols.length; i++) {
                var dIndex = cols[i] ? cols[i].dataIndex : '';
                if (dIndex === 'NumeroCompletoDocumento') temDoc = true;
                if (dIndex === 'CodigoDeDocumentoAuxiliar') temAux = true;
                if (dIndex === 'DataPrevisaoInicioAnterior' || dIndex === 'DataPrevisaoFinalAnterior') temPrev = true;
            }
            if (temDoc && temAux && temPrev) return true;
        }
    } catch(e) {}
    return false;
}

function obterGridSelecaoManutencaoDatas() {
    if (!window.Ext || !window.Ext.ComponentQuery) return null;
    try {
        var grids = window.Ext.ComponentQuery.query('ListViewDeSelecaoDeDocumentosParaManutencaoDeDatas') || [];
        for (var i = 0; i < grids.length; i++) {
            if (grids[i] && !grids[i].isDestroyed) return grids[i];
        }
        grids = window.Ext.ComponentQuery.query('[itemid=listaDeDocumentosParaManutencaoDeDatas]') || [];
        for (var j = 0; j < grids.length; j++) {
            if (grids[j] && !grids[j].isDestroyed) return grids[j];
        }
    } catch(e) {}
    return null;
}

function registroCorrespondeDocOuAux(reg, termo) {
    if (!termo) return true;
    var t = String(termo).trim().toUpperCase();
    if (!t) return true;

    var tNorm = t.replace(/[\s\-_/]/g, '');

    // 1. Número do documento (ex: 2003)
    var numDoc = (reg.NumeroDoDocumento !== undefined && reg.NumeroDoDocumento !== null) ? String(reg.NumeroDoDocumento).trim().toUpperCase() : '';
    if (numDoc) {
        if (numDoc === t || numDoc.indexOf(t) !== -1) return true;
        if (tNorm && numDoc.indexOf(tNorm) !== -1) return true;
    }

    // 2. Número completo do documento (ex: 100-SOP -1 -2003)
    var numCompleto = (reg.NumeroCompletoDocumento !== undefined && reg.NumeroCompletoDocumento !== null) ? String(reg.NumeroCompletoDocumento).trim().toUpperCase() : '';
    if (numCompleto) {
        if (numCompleto.indexOf(t) !== -1) return true;
        var numCompNorm = numCompleto.replace(/[\s\-_/]/g, '');
        if (tNorm && numCompNorm.indexOf(tNorm) !== -1) return true;
    }

    // 3. Código auxiliar (ex: BRA2804/20P)
    var codAux = (reg.CodigoDeDocumentoAuxiliar !== undefined && reg.CodigoDeDocumentoAuxiliar !== null) ? String(reg.CodigoDeDocumentoAuxiliar).trim().toUpperCase() : '';
    if (codAux) {
        if (codAux.indexOf(t) !== -1) return true;
        var codAuxNorm = codAux.replace(/[\s\-_/]/g, '');
        if (tNorm && codAuxNorm.indexOf(tNorm) !== -1) return true;
    }

    return false;
}


// --------------------------------------------------------------------------
// --------------------------------------------------------------------------
// 6.3.1 Importacao e Selecao em Massa de Itens via CSV / Lista (Manutencao de Datas)
// --------------------------------------------------------------------------

function converterDataBr(str) {
    if (!str) return null;
    if (str instanceof Date) return isNaN(str.getTime()) ? null : str;
    var limpo = String(str).trim().replace(/^["']|["']$/g, '');
    if (!limpo) return null;
    var parteData = limpo.split(/[\sT]/)[0];
    var partes = parteData.split(/[\/\-]/);
    if (partes.length !== 3) return null;

    var dia, mes, ano;
    if (partes[0].length === 4) {
        // Formato ISO: YYYY-MM-DD
        ano = parseInt(partes[0], 10);
        mes = parseInt(partes[1], 10) - 1;
        dia = parseInt(partes[2], 10);
    } else {
        // Formato BR: DD/MM/YYYY ou DD-MM-YYYY
        dia = parseInt(partes[0], 10);
        mes = parseInt(partes[1], 10) - 1;
        ano = parseInt(partes[2], 10);
        if (ano < 100) ano += 2000;
    }

    if (isNaN(dia) || isNaN(mes) || isNaN(ano) || mes < 0 || mes > 11 || dia < 1 || dia > 31) {
        return null;
    }
    var dt = new Date(ano, mes, dia);
    if (isNaN(dt.getTime())) return null;
    return dt;
}

function normalizarTextoCabecalhoCsv(str) {
    var s = String(str || '').trim().toLowerCase();
    try {
        s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    } catch (e) {}
    return s.replace(/[^a-z0-9]/g, '');
}

function extrairNumeroPedidoSop(valor) {
    var s = String(valor || '').trim().toUpperCase();
    if (!s) return '';
    if (/^\d+$/.test(s)) {
        return String(parseInt(s, 10));
    }
    var m = s.match(/(?:-|\s|^)(\d+)$/);
    if (m && m[1]) {
        return String(parseInt(m[1], 10));
    }
    return s;
}

function normalizarCodigoProdutoCsv(valor) {
    var s = String(valor || '').trim().toUpperCase();
    if (!s) return { cod: '', ref: '', completo: '' };
    var idxTraco = s.indexOf(' -');
    if (idxTraco !== -1) {
        s = s.substring(0, idxTraco).trim();
    }
    var idxPonto = s.lastIndexOf('.');
    if (idxPonto > 0) {
        var c = s.substring(0, idxPonto).trim();
        var r = s.substring(idxPonto + 1).trim();
        return { cod: c, ref: r, completo: c + '.' + r };
    }
    return { cod: s, ref: '', completo: s };
}

function normalizarAuxiliarManutencao(valor) {
    return String(valor || '').trim().toUpperCase().replace(/\s+/g, ' ').replace(/\s*-\s*/g, ' - ');
}

function dividirAuxiliarBaseESufixo(valorNorm) {
    var s = normalizarAuxiliarManutencao(valorNorm);
    if (!s) return { base: '', sufixo: '' };
    var idx = s.indexOf(' - ');
    if (idx !== -1) {
        return {
            base: s.substring(0, idx).trim(),
            sufixo: s.substring(idx + 3).trim()
        };
    }
    return { base: s, sufixo: '' };
}

function auxiliarCorrespondeManutencao(csvAux, regAux) {
    var aCsv = normalizarAuxiliarManutencao(csvAux);
    var aReg = normalizarAuxiliarManutencao(regAux);
    if (!aCsv || !aReg) return false;
    if (aCsv === aReg) return true;

    var pCsv = dividirAuxiliarBaseESufixo(aCsv);
    var pReg = dividirAuxiliarBaseESufixo(aReg);

    // Se ambos especificam sufixo (ex: - I vs - M), exige sufixo igual
    if (pCsv.sufixo && pReg.sufixo && pCsv.sufixo !== pReg.sufixo) {
        return false;
    }

    if (pCsv.base === pReg.base) return true;

    var baseCsvSemP = pCsv.base.replace(/(\/\d+)P$/i, '$1');
    var baseRegSemP = pReg.base.replace(/(\/\d+)P$/i, '$1');
    return baseCsvSemP !== '' && baseCsvSemP === baseRegSemP;
}

function dividirLinhaCsvRespeitandoAspas(linha, sep) {
    var res = [];
    var atual = '';
    var emAspas = false;
    for (var i = 0; i < linha.length; i++) {
        var ch = linha.charAt(i);
        if (ch === '"') {
            if (emAspas && linha.charAt(i + 1) === '"') {
                atual += '"';
                i++;
            } else {
                emAspas = !emAspas;
            }
        } else if (ch === sep && !emAspas) {
            res.push(atual.trim().replace(/^["']|["']$/g, ''));
            atual = '';
        } else {
            atual += ch;
        }
    }
    res.push(atual.trim().replace(/^["']|["']$/g, ''));
    return res;
}

function ehStringDataCsv(val) {
    var s = String(val || '').trim();
    return /^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}(?:\s+\d{2}:\d{2}(?::\d{2})?)?$/.test(s) ||
           /^\d{4}-\d{2}-\d{2}(?:[T\s].*)?$/.test(s);
}

function detectarMapaCabecalhoCsv(colunas) {
    var mapa = {};
    var qtdReconhecidas = 0;

    for (var c = 0; c < colunas.length; c++) {
        var norm = normalizarTextoCabecalhoCsv(colunas[c]);
        if (!norm) continue;

        if (norm === 'codpedido' || norm === 'pedido' || norm === 'sop' || norm === 'documento' || norm === 'doc' ||
            norm === 'numdoc' || norm === 'numerodocumento' || norm === 'numerododocumento' ||
            norm === 'numerocompletodocumento' || norm === 'op' || norm === 'orp') {
            if (mapa.codPedido === undefined) { mapa.codPedido = c; qtdReconhecidas++; }
        } else if (norm === 'codauxiliar' || norm === 'codigoauxiliar' || norm === 'auxiliar' ||
                   norm === 'codigodedocumentoauxiliar' || norm === 'codestruturado' ||
                   norm === 'codigoestruturado' || norm === 'estruturado' || norm === 'codest') {
            if (mapa.codAuxiliar === undefined) { mapa.codAuxiliar = c; qtdReconhecidas++; }
        } else if (norm === 'codproduto' || norm === 'codigoproduto' || norm === 'codigodoproduto' ||
                   norm === 'idproduto' || norm === 'iddoproduto' || norm === 'idrefdoproduto' ||
                   norm === 'produto' || norm === 'prod' || norm === 'codprod' || norm === 'sku' || norm === 'referencia') {
            if (mapa.codProduto === undefined) { mapa.codProduto = c; qtdReconhecidas++; }
        } else if (norm === 'item' || norm === 'numitem' || norm === 'numeroitem' ||
                   norm === 'numerodoitem' || norm === 'numeroitemesubitem') {
            if (mapa.item === undefined) { mapa.item = c; qtdReconhecidas++; }
        } else if (norm === 'novadata' || norm === 'data' || norm === 'dtprevisao' || norm === 'previsao' ||
                   norm === 'dataprevisao' || norm === 'novaprevisao') {
            if (mapa.novaData === undefined) { mapa.novaData = c; qtdReconhecidas++; }
        } else if (norm === 'datainicio' || norm === 'dtinicio' || norm === 'previsaoinicio' ||
                   norm === 'novaprevisaoinicio' || norm === 'dataprevisaoinicio') {
            if (mapa.dataInicio === undefined) { mapa.dataInicio = c; qtdReconhecidas++; }
        } else if (norm === 'datafim' || norm === 'datatermino' || norm === 'dtfim' || norm === 'dttermino' ||
                   norm === 'previsaofim' || norm === 'previsaotermino' || norm === 'novaprevisaofim' ||
                   norm === 'novaprevisaotermino' || norm === 'dataprevisaofinal' || norm === 'dataprevisaotermino') {
            if (mapa.dataFim === undefined) { mapa.dataFim = c; qtdReconhecidas++; }
        }
    }

    return qtdReconhecidas > 0 ? mapa : null;
}

function parsearCsvManutencaoDatas(texto) {
    if (!texto || typeof texto !== 'string') return [];
    var textoLimpo = texto.replace(/^\uFEFF/, '');
    var linhas = textoLimpo.split(/\r?\n/);
    var itens = [];
    var mapaCabecalho = null;
    var primeiraLinhaNaoVazia = true;

    for (var i = 0; i < linhas.length; i++) {
        var linha = linhas[i].trim();
        if (!linha) continue;

        // Detecta separador prioritario: Tab > ; > | > ,
        var sep = ';';
        if (linha.indexOf('\t') !== -1) sep = '\t';
        else if (linha.indexOf(';') !== -1) sep = ';';
        else if (linha.indexOf('|') !== -1) sep = '|';
        else if (linha.indexOf(',') !== -1) sep = ',';

        var colunas = dividirLinhaCsvRespeitandoAspas(linha, sep);

        if (primeiraLinhaNaoVazia) {
            primeiraLinhaNaoVazia = false;
            var mapaDetectado = detectarMapaCabecalhoCsv(colunas);
            if (mapaDetectado) {
                mapaCabecalho = mapaDetectado;
                continue;
            }
        }

        var codPedidoRaw = '';
        var codAuxiliar = '';
        var codProduto = '';
        var numItem = '';
        var novaData = '';
        var dataInicio = '';
        var dataFim = '';

        if (mapaCabecalho) {
            if (mapaCabecalho.codPedido !== undefined) codPedidoRaw = colunas[mapaCabecalho.codPedido] || '';
            if (mapaCabecalho.codAuxiliar !== undefined) codAuxiliar = colunas[mapaCabecalho.codAuxiliar] || '';
            if (mapaCabecalho.codProduto !== undefined) codProduto = colunas[mapaCabecalho.codProduto] || '';
            if (mapaCabecalho.item !== undefined) numItem = colunas[mapaCabecalho.item] || '';
            if (mapaCabecalho.novaData !== undefined) novaData = colunas[mapaCabecalho.novaData] || '';
            if (mapaCabecalho.dataInicio !== undefined) dataInicio = colunas[mapaCabecalho.dataInicio] || '';
            if (mapaCabecalho.dataFim !== undefined) dataFim = colunas[mapaCabecalho.dataFim] || '';
        } else {
            // Classificacao heuristica quando nao ha cabecalho
            for (var c = 0; c < colunas.length; c++) {
                var val = (colunas[c] || '').trim();
                if (!val) continue;

                if (ehStringDataCsv(val)) {
                    if (!novaData && !dataInicio) {
                        novaData = val;
                    } else if (!dataFim) {
                        if (!dataInicio) dataInicio = novaData;
                        dataFim = val;
                        novaData = '';
                    }
                    continue;
                }

                // Codigo auxiliar / Estruturado geralmente possui "/" (ex: PTN0024/26, PTB6422/26P - I)
                if (val.indexOf('/') !== -1) {
                    if (!codAuxiliar) codAuxiliar = val;
                    continue;
                }

                // Formato completo de SOP (ex: 100-SOP-1 -22914)
                if (/SOP/i.test(val) && /\d/.test(val)) {
                    if (!codPedidoRaw) codPedidoRaw = val;
                    continue;
                }

                // Numero inteiro puro
                if (/^\d+$/.test(val)) {
                    if (!codPedidoRaw && c === 0) {
                        codPedidoRaw = val;
                    } else if (!codPedidoRaw && codAuxiliar && !codProduto && parseInt(val, 10) >= 100) {
                        codPedidoRaw = val;
                    } else if (codPedidoRaw && !codProduto && parseInt(val, 10) >= 1000) {
                        codProduto = val;
                    } else if (!numItem) {
                        numItem = val;
                    } else if (!codProduto) {
                        codProduto = val;
                    }
                    continue;
                }

                // Numero decimal pequeno (ex: 1.0, 26.0) -> item se ja tiver pedido ou auxiliar
                if (/^\d{1,3}\.\d+$/.test(val)) {
                    if ((codPedidoRaw || codAuxiliar) && !numItem) {
                        numItem = val;
                    } else if (!codProduto) {
                        codProduto = val;
                    }
                    continue;
                }

                // Codigo alfanumerico de produto (ex: PTN012110000, PTN012110000.0, PTN012110000.0 -DESC)
                if (!codProduto) {
                    codProduto = val;
                } else if (!codAuxiliar) {
                    codAuxiliar = val;
                }
            }
        }

        // Fallback se o usuario passou cod_auxiliar no campo documento (ex: pelo cabecalho "documento")
        if (codPedidoRaw && codPedidoRaw.indexOf('/') !== -1 && !codAuxiliar) {
            codAuxiliar = codPedidoRaw;
            codPedidoRaw = '';
        }

        var codPedidoExtraido = codPedidoRaw ? extrairNumeroPedidoSop(codPedidoRaw) : '';
        if (!codPedidoExtraido && !codAuxiliar) continue;

        itens.push({
            linhaOriginal: i + 1,
            codPedido: codPedidoExtraido,
            documentoOriginal: codPedidoRaw,
            codAuxiliar: codAuxiliar,
            codProduto: codProduto,
            item: numItem,
            novaData: novaData,
            dataInicio: dataInicio,
            dataFim: dataFim
        });
    }

    return itens;
}

function itemCorrespondeAoRegistro(itemCsv, reg) {
    if (!itemCsv || !reg) return false;
    var codPedidoCsv = String(itemCsv.codPedido || '').trim().toUpperCase();
    var codAuxCsv = String(itemCsv.codAuxiliar || '').trim();
    var codProdCsv = String(itemCsv.codProduto || '').trim();
    var itemNumCsv = String(itemCsv.item || '').trim();

    var regData = reg.data || reg;
    var regDocNum = String(regData.NumeroDoDocumento !== undefined && regData.NumeroDoDocumento !== null ? regData.NumeroDoDocumento : '').trim().toUpperCase();
    var regDocCompleto = String(regData.NumeroCompletoDocumento !== undefined && regData.NumeroCompletoDocumento !== null ? regData.NumeroCompletoDocumento : '').trim().toUpperCase();
    var regCodAux = String(regData.CodigoDeDocumentoAuxiliar !== undefined && regData.CodigoDeDocumentoAuxiliar !== null ? regData.CodigoDeDocumentoAuxiliar : '').trim();
    var regItem = String(regData.NumeroDoItem !== undefined && regData.NumeroDoItem !== null ? regData.NumeroDoItem : '').trim();
    var regItemESubitem = String(regData.NumeroItemESubitem !== undefined && regData.NumeroItemESubitem !== null ? regData.NumeroItemESubitem : '').trim();

    // 1. Validar Pedido (cod_pedido SOP) OU Codigo Auxiliar (Estruturado)
    var bateuPedido = false;
    if (codPedidoCsv) {
        var puroCsv = extrairNumeroPedidoSop(codPedidoCsv);
        var puroRegDoc = regDocNum ? extrairNumeroPedidoSop(regDocNum) : '';
        var puroRegCompleto = regDocCompleto ? extrairNumeroPedidoSop(regDocCompleto) : '';

        if (puroRegDoc && puroRegDoc === puroCsv) {
            bateuPedido = true;
        } else if (puroRegCompleto && puroRegCompleto === puroCsv) {
            bateuPedido = true;
        } else if (regDocCompleto && regDocCompleto === codPedidoCsv) {
            bateuPedido = true;
        }
    }

    var bateuAux = false;
    if (codAuxCsv && regCodAux) {
        bateuAux = auxiliarCorrespondeManutencao(codAuxCsv, regCodAux);
    }

    if (!bateuPedido && !bateuAux) return false;

    // 2. Validar cod_produto (IDDoProduto / IdRefDoProduto)
    if (codProdCsv) {
        var csvP = normalizarCodigoProdutoCsv(codProdCsv);
        var regCod = String(regData.IDDoProduto !== undefined && regData.IDDoProduto !== null ? regData.IDDoProduto : '').trim().toUpperCase();
        var regRef = String(regData.RefDoProduto !== undefined && regData.RefDoProduto !== null ? regData.RefDoProduto : '').trim().toUpperCase();
        var regIdRef = String(regData.IdRefDoProduto !== undefined && regData.IdRefDoProduto !== null ? regData.IdRefDoProduto : '').trim().toUpperCase();

        if (!regCod && !regIdRef && regData.Produto) {
            var regFallback = normalizarCodigoProdutoCsv(regData.Produto);
            regCod = regFallback.cod;
            regRef = regFallback.ref;
            regIdRef = regFallback.completo;
        }

        var bateuProd = false;
        if (csvP.ref) {
            if ((regCod && regCod === csvP.cod && (!regRef || regRef === csvP.ref)) ||
                (regIdRef && regIdRef === csvP.completo)) {
                bateuProd = true;
            }
        } else if (csvP.cod) {
            if ((regCod && regCod === csvP.cod) ||
                (regIdRef && (regIdRef === csvP.cod || regIdRef.indexOf(csvP.cod + '.') === 0))) {
                bateuProd = true;
            }
        }

        if (!bateuProd) return false;
    }

    // 3. Validar item (opcional - se nao informado, seleciona todos os itens correspondentes do pedido, inclusive cod_produto duplicados)
    if (itemNumCsv) {
        var itemNumFloat = parseFloat(itemNumCsv);
        var regItemFloat = parseFloat(regItemESubitem || regItem);
        if (!isNaN(itemNumFloat) && !isNaN(regItemFloat) && itemNumFloat === regItemFloat) {
            return true;
        }
        if (regItem === itemNumCsv || regItemESubitem === itemNumCsv) {
            return true;
        }
        return false;
    }

    return true;
}

function obterChaveItemManutencao(modelReg) {
    if (!modelReg) return '';
    var d = modelReg.data || modelReg;
    var docKey = (d.IDDoDocumento !== undefined && d.IDDoDocumento !== null && d.IDDoDocumento !== '')
        ? String(d.IDDoDocumento)
        : String(d.NumeroDoDocumento || d.NumeroCompletoDocumento || '');
    var numItem = (d.NumeroDoItem !== undefined && d.NumeroDoItem !== null) ? String(d.NumeroDoItem) : '';
    var numSub = (d.NumeroDoSubItem !== undefined && d.NumeroDoSubItem !== null) ? String(d.NumeroDoSubItem) : '0';
    if (d.ID && !docKey) return String(d.ID);
    return docKey + '|' + numItem + '|' + numSub;
}

function adicionarItemSeNaoExistir(lista, modelReg) {
    if (!lista || !modelReg) return false;
    var d = modelReg.data || modelReg;
    var idDoc = d.IDDoDocumento;
    var numDoc = d.NumeroDoDocumento || d.NumeroCompletoDocumento;
    var numItem = d.NumeroDoItem;
    var numSub = d.NumeroDoSubItem;

    for (var i = 0; i < lista.length; i++) {
        var exist = lista[i].data || lista[i];
        var idIgual = (idDoc && exist.IDDoDocumento && exist.IDDoDocumento == idDoc) ||
                      (!idDoc && numDoc && (exist.NumeroDoDocumento == numDoc || exist.NumeroCompletoDocumento == numDoc));
        if (idIgual && exist.NumeroDoItem == numItem && (exist.NumeroDoSubItem == numSub || (!exist.NumeroDoSubItem && !numSub))) {
            lista[i] = modelReg;
            return false;
        }
    }
    lista.push(modelReg);
    return true;
}

function avancarParaPasso3Manutencao(ctrl, grid) {
    if (!ctrl) ctrl = (grid && grid._controllerManutencao) || obterControllerManutencao(grid);

    // 1. Tenta acionar clicando no botao "Proximo" visivel da barra de ferramentas superior do assistente
    var botoes = Ext.ComponentQuery.query('button') || [];
    var clicou = false;
    for (var i = 0; i < botoes.length; i++) {
        var b = botoes[i];
        var txt = (b.text || '').toLowerCase().trim();
        var visivel = !b.isVisible || b.isVisible(true);
        if (visivel && (txt === 'próximo' || txt === 'proximo' || txt.indexOf('próximo') !== -1 || txt.indexOf('proximo') !== -1) && !b.isDisabled()) {
            try {
                if (typeof b.handler === 'function') {
                    b.handler.call(b.scope || b, b);
                } else {
                    b.fireEvent('click', b);
                }
                clicou = true;
                break;
            } catch(e) {}
        }
    }
    if (clicou) return;

    // 2. Se nao achou o botao visivel na barra, tenta via controller da aba atual
    if (grid) {
        var p = grid.up('EditViewDeSelecaoDeDocumentoParaManutencaoDeDatas') || grid.up('formularioPadrao') || grid.up('panel');
        var cfg = (p && p.config) ? p.config : null;
        var ctrlReal = (cfg && cfg.contexto) ? cfg.contexto : ctrl;
        if (ctrlReal && cfg && typeof ctrlReal.acaoProximo === 'function') {
            try {
                ctrlReal.acaoProximo(cfg);
                return;
            } catch(e) {}
        }
        if (ctrlReal && ctrlReal.assistente && typeof ctrlReal.ativarPasso === 'function' && cfg) {
            try {
                ctrlReal.ativarPasso(cfg, ctrlReal.assistente.setarPasso(3));
                return;
            } catch(e) {}
        }
    }
}

function obterFormatacaoItemCsv(it) {
    var partes = [];
    if (it.codPedido) partes.push('SOP ' + it.codPedido);
    if (it.codAuxiliar) partes.push(it.codAuxiliar);
    if (it.codProduto) partes.push(it.codProduto);
    if (it.item) partes.push('Item ' + it.item);
    return partes.join(' | ') || ('Linha ' + (it.linhaOriginal || '?'));
}

function buscarItensNoServidorEAvancar(ctrl, grid, itensCsv, dtIniVal, dtFimVal, motivoVal, obsVal, win, progressBar, lblStatus, btnAcao) {
    var mapaPedidos = {};
    itensCsv.forEach(function(it) {
        var grupoKey = '';
        if (it.codPedido) {
            grupoKey = 'PED:' + it.codPedido;
        } else if (it.codAuxiliar) {
            grupoKey = 'AUX:' + normalizarAuxiliarManutencao(it.codAuxiliar);
        }
        if (!grupoKey) return;

        if (!mapaPedidos[grupoKey]) {
            mapaPedidos[grupoKey] = {
                tipo: it.codPedido ? 'pedido' : 'auxiliar',
                codPedido: it.codPedido || '',
                codAuxiliar: it.codAuxiliar || '',
                label: it.codPedido ? ('SOP ' + it.codPedido) : it.codAuxiliar,
                itens: []
            };
        } else if (!mapaPedidos[grupoKey].codAuxiliar && it.codAuxiliar) {
            mapaPedidos[grupoKey].codAuxiliar = it.codAuxiliar;
        }
        mapaPedidos[grupoKey].itens.push(it);
    });

    var listaGruposKeys = Object.keys(mapaPedidos);
    var totalGrupos = listaGruposKeys.length;

    if (totalGrupos === 0) {
        lblStatus.update('<div style="font-size: 11px; color: #dc2626; font-weight: bold;">Nenhum Codigo de Pedido (SOP) ou Codigo Auxiliar identificado no texto/CSV.</div>');
        btnAcao.setDisabled(false);
        return;
    }

    btnAcao.setDisabled(true);
    progressBar.setVisible(true);
    progressBar.updateProgress(0, 'Iniciando busca no servidor...');
    lblStatus.update('<div style="font-size: 11px; color: #15428b; font-weight: bold;">Consultando ' + totalGrupos + ' pedido(s) para localizar ' + itensCsv.length + ' linha(s) no ERP...</div>');

    var urlListar = (grid.store && grid.store.proxy && grid.store.proxy.url) ? grid.store.proxy.url : '/ag2web.aplicacao/ManutencaoDeDatas/Listar';
    var proxyMethod = 'GET';

    var extraParamsPadrao = (grid.store && grid.store.proxy && grid.store.proxy.extraParams) ? grid.store.proxy.extraParams : {};
    var painelPasso2 = grid.up ? (grid.up('EditViewDeSelecaoDeDocumentoParaManutencaoDeDatas') || grid.up('formularioPadrao') || grid.up('panel')) : null;
    var modelConfigPasso2 = (painelPasso2 && painelPasso2.config && painelPasso2.config.model && painelPasso2.config.model.data) ? painelPasso2.config.model.data : null;

    var tmvPadrao = extraParamsPadrao.tmv ||
                    extraParamsPadrao.IdDoTipoDeMovimento ||
                    (modelConfigPasso2 ? modelConfigPasso2.IdDoTipoDeMovimento : null) ||
                    (ctrl.model && ctrl.model.data ? ctrl.model.data.IdDoTipoDeMovimento : null) ||
                    'I507';

    var dataInicialBusca = new Date(2020, 0, 1);
    if (extraParamsPadrao.dataInicial instanceof Date && !isNaN(extraParamsPadrao.dataInicial.getTime()) && extraParamsPadrao.dataInicial < dataInicialBusca) {
        dataInicialBusca = extraParamsPadrao.dataInicial;
    }
    var dataFinalBusca = new Date(2030, 11, 31);
    if (extraParamsPadrao.dataFinal instanceof Date && !isNaN(extraParamsPadrao.dataFinal.getTime()) && extraParamsPadrao.dataFinal > dataFinalBusca) {
        dataFinalBusca = extraParamsPadrao.dataFinal;
    }

    if (!Array.isArray(ctrl.listaDeItensParaManutencao)) {
        ctrl.listaDeItensParaManutencao = [];
    }

    var chavesItensEncontrados = {};
    var linhasCsvEncontradas = {};
    var gruposConcluidos = 0;
    var gruposNaoEncontrados = [];
    var cancelado = false;

    if (win && typeof win.on === 'function') {
        win.on('beforeclose', function() {
            cancelado = true;
        });
    }

    function aplicarMatchNoRegistro(itCsv, modelReg) {
        var dataIniFinal = converterDataBr(itCsv.dataInicio) || converterDataBr(itCsv.novaData) || dtIniVal;
        var dataFimFinal = converterDataBr(itCsv.dataFim) || converterDataBr(itCsv.novaData) || dtFimVal || dataIniFinal;

        modelReg.data.DataPrevisaoInicioAtual = dataIniFinal;
        modelReg.data.DataPrevisaoFinalAtual = dataFimFinal;
        modelReg.data.CodigoDoMotivo = motivoVal;
        modelReg.data.Observacao = obsVal;

        adicionarItemSeNaoExistir(ctrl.listaDeItensParaManutencao, modelReg);
        chavesItensEncontrados[obterChaveItemManutencao(modelReg)] = true;
        linhasCsvEncontradas[itCsv.linhaOriginal] = true;
    }

    // 0. Pre-verificacao no store local da grid se todos os registros ja estiverem carregados
    var registrosLocais = (grid.store && grid.store.getRange) ? grid.store.getRange() : [];
    var totalLocal = (grid.store && grid.store.getTotalCount) ? grid.store.getTotalCount() : registrosLocais.length;
    if (registrosLocais.length > 0 && registrosLocais.length >= totalLocal) {
        for (var rLoc = 0; rLoc < registrosLocais.length; rLoc++) {
            var recLoc = registrosLocais[rLoc];
            var modelLoc = Ext.create('GMF.model.Projecao.MovimentacaoDeEntradaESaida.ManutencaoDeDatas.ProjecaoDeManutencaoDeDatasDeProducao', recLoc.data || recLoc);
            for (var iCsvLoc = 0; iCsvLoc < itensCsv.length; iCsvLoc++) {
                var itLoc = itensCsv[iCsvLoc];
                if (itemCorrespondeAoRegistro(itLoc, modelLoc)) {
                    aplicarMatchNoRegistro(itLoc, modelLoc);
                }
            }
        }
    }

    var CONCORRENCIA = 4;
    var indiceGrupoAtual = 0;

    function montarEstrategiasGrupo(grupo) {
        var estrategias = [];
        var vistas = {};

        function addEstrategia(usarRangeDoc, termo) {
            if (termo === null || termo === undefined || termo === '') return;
            var chave = (usarRangeDoc ? 'R:' : 'Q:') + String(termo).toUpperCase();
            if (vistas[chave]) return;
            vistas[chave] = true;
            estrategias.push({ usarRangeDoc: usarRangeDoc, termo: termo });
        }

        if (grupo.codPedido) {
            var numInt = parseInt(grupo.codPedido, 10);
            if (!isNaN(numInt) && /^\d+$/.test(grupo.codPedido)) {
                addEstrategia(true, numInt);
            }
            addEstrategia(false, grupo.codPedido);
        }

        if (grupo.codAuxiliar) {
            var auxNorm = String(grupo.codAuxiliar).trim();
            addEstrategia(false, auxNorm);

            var partesAux = dividirAuxiliarBaseESufixo(auxNorm);
            if (partesAux.base && partesAux.base !== auxNorm.toUpperCase()) {
                addEstrategia(false, partesAux.base);
            }
            var baseSemP = (partesAux.base || auxNorm).replace(/(\/\d+)P$/i, '$1');
            if (baseSemP && baseSemP !== auxNorm.toUpperCase()) {
                addEstrategia(false, baseSemP);
            }
        }

        return estrategias;
    }

    // Monta os exatos parametros esperados pelo metodo C# ActionResult Listar(...)
    // Nunca duplicar nomes camelCase/PascalCase nem incluir idDoProduto da tela 1
    function montarParamsConsulta(estrategia, startOffset, pageNum) {
        var p = {
            page: pageNum || 1,
            start: startOffset || 0,
            limit: 500,
            tmv: tmvPadrao,
            dataInicial: dataInicialBusca,
            dataFinal: dataFinalBusca
        };

        if (estrategia.usarRangeDoc) {
            p.numeroDocumentoInicial = estrategia.termo;
            p.numeroDocumentoFinal = estrategia.termo;
        } else {
            p.valorDeConsulta = estrategia.termo;
        }
        return p;
    }

    function buscarTodasPaginasEstrategia(estrategia, aoConcluir) {
        var todosRegistros = [];
        var maxPaginas = 4; // Ate 2.000 itens por pedido

        function buscarPagina(paginaIdx) {
            if (cancelado) return;
            var startOffset = paginaIdx * 500;
            var params = montarParamsConsulta(estrategia, startOffset, paginaIdx + 1);

            Ext.Ajax.request({
                url: urlListar,
                method: proxyMethod,
                params: params,
                timeout: 30000,
                _isBuscaAutomaticaCsv: true,
                success: function(resp) {
                    if (cancelado) return;
                    var dados;
                    try {
                        dados = Ext.decode(resp.responseText);
                    } catch (e) {
                        dados = {};
                    }
                    var regs = (dados && Array.isArray(dados.registros)) ? dados.registros : [];
                    var totalServidor = (dados && typeof dados.total === 'number') ? dados.total : regs.length;

                    for (var i = 0; i < regs.length; i++) {
                        todosRegistros.push(regs[i]);
                    }

                    if (regs.length >= 500 && todosRegistros.length < totalServidor && (paginaIdx + 1) < maxPaginas) {
                        buscarPagina(paginaIdx + 1);
                    } else {
                        aoConcluir(true, todosRegistros);
                    }
                },
                failure: function() {
                    if (cancelado) return;
                    aoConcluir(false, todosRegistros);
                }
            });
        }

        buscarPagina(0);
    }

    function processarProximoGrupo() {
        if (cancelado) return;

        if (indiceGrupoAtual >= totalGrupos) {
            if (gruposConcluidos >= totalGrupos) {
                finalizarBusca();
            }
            return;
        }

        var keyGrupo = listaGruposKeys[indiceGrupoAtual++];
        var grupo = mapaPedidos[keyGrupo];
        var itensDesteGrupo = grupo.itens || [];

        // Se todas as linhas deste grupo ja foram satisfeitas pelo cache local completo, pula chamada de rede
        var todasJaEncontradasLocal = itensDesteGrupo.every(function(it) {
            return !!linhasCsvEncontradas[it.linhaOriginal];
        });
        if (todasJaEncontradasLocal) {
            avancarProgresso();
            return;
        }

        var estrategias = montarEstrategiasGrupo(grupo);

        function tentarEstrategia(estIdx) {
            if (cancelado) return;
            if (estIdx >= estrategias.length) {
                var algumaLinhaBateu = itensDesteGrupo.some(function(it) {
                    return !!linhasCsvEncontradas[it.linhaOriginal];
                });
                if (!algumaLinhaBateu) {
                    gruposNaoEncontrados.push(grupo.label);
                }
                avancarProgresso();
                return;
            }

            buscarTodasPaginasEstrategia(estrategias[estIdx], function(sucesso, todosRegistros) {
                if (cancelado) return;

                if (sucesso && todosRegistros.length > 0) {
                    // Itera por TODOS os registros sem dar break para selecionar todos os cod_produto repetidos no pedido
                    for (var r = 0; r < todosRegistros.length; r++) {
                        var modelReg = Ext.create('GMF.model.Projecao.MovimentacaoDeEntradaESaida.ManutencaoDeDatas.ProjecaoDeManutencaoDeDatasDeProducao', todosRegistros[r]);
                        for (var k = 0; k < itensDesteGrupo.length; k++) {
                            var itCsv = itensDesteGrupo[k];
                            if (itemCorrespondeAoRegistro(itCsv, modelReg)) {
                                aplicarMatchNoRegistro(itCsv, modelReg);
                            }
                        }
                    }

                    var todasLinhasBateram = itensDesteGrupo.every(function(it) {
                        return !!linhasCsvEncontradas[it.linhaOriginal];
                    });
                    if (todasLinhasBateram) {
                        avancarProgresso();
                        return;
                    }

                    // Se esta estrategia trouxe registros que pertencem a este pedido (mas algum cod_produto nao existe nele), nao precisa repetir outras estrategias do mesmo pedido
                    var algumaBateu = itensDesteGrupo.some(function(it) {
                        return !!linhasCsvEncontradas[it.linhaOriginal];
                    });
                    if (algumaBateu) {
                        avancarProgresso();
                        return;
                    }
                }

                tentarEstrategia(estIdx + 1);
            });
        }

        tentarEstrategia(0);
    }

    function avancarProgresso() {
        gruposConcluidos++;
        var totalUnicosAtual = Object.keys(chavesItensEncontrados).length;
        var pct = totalGrupos > 0 ? (gruposConcluidos / totalGrupos) : 1;
        progressBar.updateProgress(pct, Math.round(pct * 100) + '% (' + gruposConcluidos + ' de ' + totalGrupos + ' pedidos)');
        lblStatus.update('<div style="font-size: 11px; color: #1e293b;">Consultando servidor (TMV ' + tmvPadrao + ')... <b>' + totalUnicosAtual + '</b> item(ns) localizado(s).</div>');

        if (indiceGrupoAtual < totalGrupos) {
            processarProximoGrupo();
        } else if (gruposConcluidos >= totalGrupos) {
            finalizarBusca();
        }
    }

    function finalizarBusca() {
        if (cancelado) return;
        btnAcao.setDisabled(false);
        progressBar.updateProgress(1, '100% - Busca concluida!');

        var totalUnicos = Object.keys(chavesItensEncontrados).length;
        var itensNaoEncontrados = [];
        for (var i = 0; i < itensCsv.length; i++) {
            if (!linhasCsvEncontradas[itensCsv[i].linhaOriginal]) {
                itensNaoEncontrados.push(obterFormatacaoItemCsv(itensCsv[i]));
            }
        }

        if (itensNaoEncontrados.length > 0) {
            console.warn('[ERP Optimizer] Itens da lista/CSV nao localizados no ERP:', itensNaoEncontrados);
        }

        if (totalUnicos > 0) {
            var linhasEncontradasCount = Object.keys(linhasCsvEncontradas).length;
            var msgSucesso = '<div style="font-size: 12px; color: #15803d; font-weight: bold; margin-top: 6px;">' +
                             totalUnicos + ' item(ns) localizado(s) no ERP (de ' + linhasEncontradasCount + ' linha(s) da lista) e preparados com as novas datas!</div>';
            if (itensNaoEncontrados.length > 0) {
                msgSucesso += '<div style="font-size: 10px; color: #b45309; margin-top: 4px;">Nao localizados (' + itensNaoEncontrados.length + '): ' +
                              itensNaoEncontrados.slice(0, 6).join('; ') + (itensNaoEncontrados.length > 6 ? '...' : '') + '</div>';
            }
            msgSucesso += '<div style="font-size: 11px; color: #15428b; font-weight: 600; margin-top: 6px;">Avancando para o Passo 3 (Confirmacao)...</div>';
            lblStatus.update(msgSucesso);

            setTimeout(function() {
                if (cancelado) return;
                try { win.close(); } catch(e) {}
                avancarParaPasso3Manutencao(ctrl, grid);
                mostrarToastNotificacao(ctrl.listaDeItensParaManutencao.length + ' item(ns) carregados para confirmacao no Passo 3!');
            }, itensNaoEncontrados.length > 0 ? 2000 : 1000);
        } else {
            var exemplosNaoEnc = itensNaoEncontrados.slice(0, 4).join('; ');
            lblStatus.update(
                '<div style="font-size: 11px; color: #dc2626; font-weight: bold; margin-top: 6px;">Nenhum item localizado no servidor para TMV "' + tmvPadrao + '". ' +
                'Verifique se o cod_pedido (SOP), cod_auxiliar e cod_produto estao corretos' +
                (exemplosNaoEnc ? ' (ex: ' + exemplosNaoEnc + ').' : '.') + '</div>'
            );
        }
    }

    for (var i = 0; i < Math.min(CONCORRENCIA, totalGrupos); i++) {
        processarProximoGrupo();
    }
}

function abrirModalImportacaoCsvManutencaoDatas(grid) {
    if (!grid || grid.isDestroyed) return;
    var ctrl = obterControllerManutencao(grid);

    var lblStatus = Ext.create('Ext.Component', {
        itemId: 'lblStatusCsv',
        html: '<div style="font-size: 11px; color: #64748b; margin-top: 6px;">Cole os dados ou carregue o CSV e clique em Buscar no Servidor e Avancar para o Passo 3.</div>'
    });

    function atualizarPreviaCsv(texto) {
        var linhasLidas = parsearCsvManutencaoDatas(texto);
        if (linhasLidas.length === 0) {
            if (texto && texto.trim() !== '') {
                lblStatus.update('<div style="font-size: 11px; color: #b45309; font-weight: bold; margin-top: 6px;">Nenhum pedido (SOP) ou codigo auxiliar identificado no texto atual.</div>');
            } else {
                lblStatus.update('<div style="font-size: 11px; color: #64748b; margin-top: 6px;">Cole os dados ou carregue o CSV e clique em Buscar no Servidor e Avancar para o Passo 3.</div>');
            }
            return;
        }
        var pedidosSet = {};
        var comProduto = 0;
        for (var i = 0; i < linhasLidas.length; i++) {
            var k = linhasLidas[i].codPedido ? ('P:' + linhasLidas[i].codPedido) : ('A:' + normalizarAuxiliarManutencao(linhasLidas[i].codAuxiliar));
            pedidosSet[k] = true;
            if (linhasLidas[i].codProduto) comProduto++;
        }
        var qtdPedidos = Object.keys(pedidosSet).length;
        lblStatus.update(
            '<div style="font-size: 11px; color: #15803d; font-weight: bold; margin-top: 6px;">Identificados: ' +
            linhasLidas.length + ' linha(s) em ' + qtdPedidos + ' pedido(s) | Com cod_produto: ' + comProduto + '.</div>'
        );
    }

    var timerPreviaCsv = null;
    var txtCsv = Ext.create('Ext.form.field.TextArea', {
        itemId: 'txtConteudoCsv',
        fieldLabel: 'Conteudo CSV ou Lista (cod_pedido ou cod_auxiliar + cod_produto)',
        labelAlign: 'top',
        emptyText: 'Cole aqui o CSV ou lista por Pedido (SOP) / Codigo Auxiliar + Codigo do Produto.\n\nExemplos aceitos:\ncod_pedido;cod_produto;nova_data\n22914;PTN012110000;30/12/2026\nPTN0024/26;PTN003510000.0;30/12/2026\n100-SOP-1 -22914;PTN013010000\n\nSe houver 2 itens com o mesmo cod_produto no mesmo pedido, ambos serao selecionados.',
        height: 185,
        width: '100%',
        cls: 'ag-textarea-csv',
        listeners: {
            change: function(campo, novoVal) {
                if (timerPreviaCsv) clearTimeout(timerPreviaCsv);
                timerPreviaCsv = setTimeout(function() {
                    atualizarPreviaCsv(novoVal);
                }, 250);
            }
        }
    });

    var dtInicio = Ext.create('Ext.form.field.Date', {
        itemId: 'dtPrevisaoInicioCsv',
        fieldLabel: 'Nova Previsao Inicio',
        format: 'd/m/Y',
        submitFormat: 'Y-m-d',
        value: new Date(),
        width: 250,
        labelWidth: 130
    });

    var dtFim = Ext.create('Ext.form.field.Date', {
        itemId: 'dtPrevisaoFimCsv',
        fieldLabel: 'Nova Previsao Termino',
        format: 'd/m/Y',
        submitFormat: 'Y-m-d',
        value: new Date(),
        width: 250,
        labelWidth: 130
    });

    dtInicio.on('change', function(cmp, newVal) {
        if (newVal) dtFim.setValue(newVal);
    });

    var txtMotivo = Ext.create('Ext.form.field.Text', {
        itemId: 'txtMotivoCsv',
        fieldLabel: 'Codigo do Motivo',
        value: 'P4',
        width: 250,
        labelWidth: 130
    });

    var txtObs = Ext.create('Ext.form.field.Text', {
        itemId: 'txtObsCsv',
        fieldLabel: 'Observacao',
        value: 'Alteracao de datas em massa via lista/CSV',
        width: '100%',
        labelWidth: 130
    });

    var progressBar = Ext.create('Ext.ProgressBar', {
        itemId: 'progressImportacaoCsv',
        width: '100%',
        height: 20,
        value: 0,
        text: 'Aguardando inicio...',
        hidden: true,
        cls: 'ag-progressbar-lote',
        margin: '8 0 4 0'
    });

    var btnCarregarArquivo = Ext.create('Ext.button.Button', {
        text: 'Carregar Arquivo CSV (.csv / .txt)',
        cls: 'ag-btn-extjs',
        handler: function() {
            var fileInput = document.createElement('input');
            fileInput.type = 'file';
            fileInput.accept = '.csv,.txt';
            fileInput.style.display = 'none';
            document.body.appendChild(fileInput);

            fileInput.onchange = function(e) {
                var file = e.target.files && e.target.files[0];
                if (!file) return;
                var reader = new FileReader();
                reader.onload = function(evt) {
                    var conteudo = evt.target.result;
                    txtCsv.setValue(conteudo);
                    atualizarPreviaCsv(conteudo);
                };
                reader.readAsText(file, 'UTF-8');
                document.body.removeChild(fileInput);
            };

            fileInput.click();
        }
    });

    var btnBuscarEAvancar = Ext.create('Ext.button.Button', {
        text: 'Buscar no Servidor e Avancar para o Passo 3',
        tooltip: 'Localiza todos os itens do CSV no ERP por cod_pedido (SOP) ou cod_auxiliar + cod_produto e envia para a Confirmacao',
        cls: 'ag-btn-extjs ag-btn-destaque-csv',
        handler: function() {
            var texto = txtCsv.getValue();
            var itens = parsearCsvManutencaoDatas(texto);
            if (!itens.length) {
                lblStatus.update('<div style="font-size: 11px; color: #dc2626; font-weight: bold;">Nenhum item valido encontrado no texto/CSV.</div>');
                return;
            }

            var dtIniVal = dtInicio.getValue();
            var dtFimVal = dtFim.getValue();
            var motivoVal = txtMotivo.getValue() || 'P4';
            var obsVal = txtObs.getValue() || '';

            if (!dtIniVal) {
                lblStatus.update('<div style="font-size: 11px; color: #dc2626; font-weight: bold;">Informe a Nova Previsao Inicio.</div>');
                return;
            }

            ctrl = obterControllerManutencao(grid) || ctrl;
            if (!ctrl) {
                lblStatus.update('<div style="font-size: 11px; color: #dc2626; font-weight: bold;">Nao foi possivel localizar o assistente ativo de Manutencao de Datas. Feche e abra novamente a tela de Manutencao de Datas.</div>');
                return;
            }
            if (grid) grid._controllerManutencao = ctrl;

            buscarItensNoServidorEAvancar(ctrl, grid, itens, dtIniVal, dtFimVal, motivoVal, obsVal, win, progressBar, lblStatus, btnBuscarEAvancar);
        }
    });

    var win = Ext.create('Ext.window.Window', {
        title: 'Manutencao de Datas - Importacao de Itens (via CSV / Lista)',
        width: 620,
        bodyPadding: '14 18',
        modal: true,
        resizable: true,
        items: [
            {
                xtype: 'component',
                html: '<div style="font-size: 13px; font-weight: bold; color: #15428b; margin-bottom: 4px;">Alteracao de Datas em Massa via CSV / Lista</div>' +
                      '<div style="font-size: 11px; color: #64748b; margin-bottom: 12px;">Informe cod_pedido (SOP) ou cod_auxiliar (Estruturado) e cod_produto. Quando o mesmo cod_produto existir em mais de um item separado no pedido, todos serao selecionados automaticamente para o Passo 3.</div>'
            },
            btnCarregarArquivo,
            { xtype: 'component', html: '<div style="margin-top: 8px;"></div>' },
            txtCsv,
            {
                xtype: 'container',
                layout: 'hbox',
                margin: '8 0 4 0',
                items: [dtInicio, { xtype: 'component', width: 20 }, dtFim]
            },
            {
                xtype: 'container',
                layout: 'hbox',
                margin: '4 0 4 0',
                items: [txtMotivo]
            },
            txtObs,
            progressBar,
            lblStatus
        ],
        buttons: [
            btnBuscarEAvancar,
            {
                text: 'Fechar',
                cls: 'ag-btn-extjs',
                handler: function() {
                    win.close();
                }
            }
        ]
    });

    win.show();
}


function obterCampoRegistroManutencao(item, prop) {
    if (!item || !prop) return null;
    if (typeof item.get === 'function') {
        var val = item.get(prop);
        if (val !== undefined) return val;
    }
    if (item.data && item.data[prop] !== undefined) {
        return item.data[prop];
    }
    return item[prop];
}

function extrairCodigoProdutoManutencao(item) {
    var codRaw = obterCampoRegistroManutencao(item, 'IDDoProduto');
    var refRaw = obterCampoRegistroManutencao(item, 'RefDoProduto');
    var cod = (codRaw !== null && codRaw !== undefined) ? String(codRaw).trim() : '';
    var ref = (refRaw !== null && refRaw !== undefined) ? String(refRaw).trim() : '';

    if (!cod) {
        var idRefRaw = obterCampoRegistroManutencao(item, 'IdRefDoProduto');
        var idRef = (idRefRaw !== null && idRefRaw !== undefined) ? String(idRefRaw).trim() : '';
        if (idRef) {
            var idxPonto = idRef.lastIndexOf('.');
            if (idxPonto !== -1) {
                cod = idRef.substring(0, idxPonto).trim();
                if (!ref) ref = idRef.substring(idxPonto + 1).trim();
            } else {
                cod = idRef;
            }
        }
    }

    if (!cod) {
        var prodRaw = obterCampoRegistroManutencao(item, 'Produto');
        var prod = (prodRaw !== null && prodRaw !== undefined) ? String(prodRaw).trim() : '';
        if (prod) {
            var idxSep = prod.indexOf(' -');
            var trechoCod = idxSep !== -1 ? prod.substring(0, idxSep).trim() : '';
            if (trechoCod) {
                var idxPontoProd = trechoCod.lastIndexOf('.');
                if (idxPontoProd !== -1) {
                    cod = trechoCod.substring(0, idxPontoProd).trim();
                    if (!ref) ref = trechoCod.substring(idxPontoProd + 1).trim();
                } else {
                    cod = trechoCod;
                }
            }
        }
    }

    return { cod: cod, ref: ref };
}

function extrairDescricaoProdutoManutencao(item) {
    var nomeRaw = obterCampoRegistroManutencao(item, 'NomeDoProduto');
    var nome = (nomeRaw !== null && nomeRaw !== undefined) ? String(nomeRaw).trim() : '';
    if (nome) return nome.replace(/^-\s*/, '').trim();

    var prodRaw = obterCampoRegistroManutencao(item, 'Produto');
    var prod = (prodRaw !== null && prodRaw !== undefined) ? String(prodRaw).trim() : '';
    if (!prod) return '';

    var idxSep = prod.indexOf(' -');
    if (idxSep !== -1) {
        return prod.substring(idxSep + 2).replace(/^-\s*/, '').trim();
    }
    return prod;
}

function compararStringsNaturaisManutencao(strA, strB) {
    var cmp = strA.localeCompare(strB, 'pt-BR', { numeric: true, sensitivity: 'base' });
    if (cmp !== 0) return cmp;
    return strA.localeCompare(strB, 'pt-BR', { sensitivity: 'base' });
}

function compararProdutoManutencaoDatas(itemA, itemB, modo, direction) {
    var mult = String(direction || 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
    var cA = extrairCodigoProdutoManutencao(itemA);
    var cB = extrairCodigoProdutoManutencao(itemB);
    var dA = extrairDescricaoProdutoManutencao(itemA);
    var dB = extrairDescricaoProdutoManutencao(itemB);

    function compararNumeroItem() {
        var numA = obterCampoRegistroManutencao(itemA, 'NumeroDoItem');
        var numB = obterCampoRegistroManutencao(itemB, 'NumeroDoItem');
        if (numA !== null && numA !== undefined && numB !== null && numB !== undefined && !isNaN(Number(numA)) && !isNaN(Number(numB))) {
            var nA = Number(numA);
            var nB = Number(numB);
            if (nA !== nB) return (nA < nB ? -1 : 1) * mult;
        }
        var itA = String(obterCampoRegistroManutencao(itemA, 'NumeroItemESubitem') || '').trim();
        var itB = String(obterCampoRegistroManutencao(itemB, 'NumeroItemESubitem') || '').trim();
        if (itA !== itB) return compararStringsNaturaisManutencao(itA, itB) * mult;
        return 0;
    }

    if (modo === 'codigo') {
        if (!cA.cod && !cB.cod) {
            return compararStringsNaturaisManutencao(dA, dB) * mult;
        }
        if (!cA.cod) return 1;
        if (!cB.cod) return -1;

        var cmpCod = compararStringsNaturaisManutencao(cA.cod, cB.cod);
        if (cmpCod !== 0) return cmpCod * mult;

        if (cA.ref !== cB.ref) {
            if (!cA.ref) return 1;
            if (!cB.ref) return -1;
            var cmpRef = compararStringsNaturaisManutencao(cA.ref, cB.ref);
            if (cmpRef !== 0) return cmpRef * mult;
        }

        if (dA !== dB) {
            var cmpDescTie = compararStringsNaturaisManutencao(dA, dB);
            if (cmpDescTie !== 0) return cmpDescTie * mult;
        }
        return compararNumeroItem();
    }

    // Modo 'descricao'
    if (!dA && !dB) {
        if (!cA.cod && !cB.cod) return 0;
        if (!cA.cod) return 1;
        if (!cB.cod) return -1;
        return compararStringsNaturaisManutencao(cA.cod, cB.cod) * mult;
    }
    if (!dA) return 1;
    if (!dB) return -1;

    var cmpDesc = compararStringsNaturaisManutencao(dA, dB);
    if (cmpDesc !== 0) return cmpDesc * mult;

    if (cA.cod !== cB.cod) {
        if (!cA.cod) return 1;
        if (!cB.cod) return -1;
        var cmpCodTie = compararStringsNaturaisManutencao(cA.cod, cB.cod);
        if (cmpCodTie !== 0) return cmpCodTie * mult;
    }
    if (cA.ref !== cB.ref) {
        if (!cA.ref) return 1;
        if (!cB.ref) return -1;
        var cmpRefTie = compararStringsNaturaisManutencao(cA.ref, cB.ref);
        if (cmpRefTie !== 0) return cmpRefTie * mult;
    }
    return compararNumeroItem();
}

function renderizarCodigoProdutoManutencao(value, metaData, record) {
    var info = extrairCodigoProdutoManutencao(record);
    var cod = (value !== null && value !== undefined && String(value).trim() !== '') ? String(value).trim() : info.cod;
    var idRef = obterCampoRegistroManutencao(record, 'IdRefDoProduto') || (cod && info.ref ? (cod + '.' + info.ref) : cod);
    var codEnc = htmlEncodeSeguro(cod);
    if (metaData && idRef) {
        metaData.tdAttr = 'data-qtip="' + htmlEncodeSeguro(idRef) + '"';
    }
    return codEnc;
}

function renderizarNomeProdutoSemCodigo(value, metaData, record) {
    var nome = extrairDescricaoProdutoManutencao(record);
    if (!nome && value !== null && value !== undefined) {
        var strVal = String(value).trim();
        var idxSep = strVal.indexOf(' -');
        if (idxSep !== -1) {
            nome = strVal.substring(idxSep + 2).replace(/^-\s*/, '').trim();
        } else {
            nome = strVal;
        }
    }
    var nomeEnc = htmlEncodeSeguro(nome);
    if (metaData && nomeEnc) {
        metaData.tdAttr = 'data-qtip="' + nomeEnc + '"';
    }
    return nomeEnc;
}

var _AG_TITULOS_OCULTOS_MANUTENCAO = {
    ID: 'ID',
    IDDoDocumento: 'ID Documento',
    EhEntrada: 'Entrada',
    NumeroDoItem: 'Núm. Item (Int)',
    NumeroDoSubItem: 'Subitem',
    IdRefDoProduto: 'Cód. + Ref. Produto',
    RefDoProduto: 'Ref. Produto'
};

var _AG_COLUNAS_VISIVEIS_MANUTENCAO = [
    { dataIndex: 'NumeroCompletoDocumento', header: 'Documento', width: 115, minWidth: 100 },
    { dataIndex: 'CodigoDeDocumentoAuxiliar', header: 'Cód. Auxiliar', width: 110, minWidth: 95 },
    { dataIndex: 'NumeroItemESubitem', header: 'Núm. Item', width: 65, minWidth: 55 },
    { dataIndex: 'IDDoProduto', header: 'Cód. Produto', width: 110, minWidth: 95, sortable: true, renderer: renderizarCodigoProdutoManutencao },
    { dataIndex: 'Produto', header: 'Produto', width: 340, minWidth: 180, sortable: true, renderer: renderizarNomeProdutoSemCodigo },
    { dataIndex: 'PostoDeTrabalho', header: 'Posto de Trabalho', width: 120, minWidth: 85 },
    { dataIndex: 'DescricaoEstagio', header: 'Estágio', width: 85, minWidth: 65 },
    { dataIndex: 'DataPrevisaoInicioAnterior', header: 'Data Previsão Inicial', width: 115, minWidth: 95 },
    { dataIndex: 'DataPrevisaoFinalAnterior', header: 'Data Previsão Término', width: 115, minWidth: 95 }
];

function transformarDefinicaoColunasManutencaoDatas(columns) {
    if (!Array.isArray(columns)) return columns;

    var porDataIndex = {};
    var extras = [];
    for (var i = 0; i < columns.length; i++) {
        var col = columns[i];
        if (!col) continue;
        if (col.dataIndex && !porDataIndex[col.dataIndex]) {
            porDataIndex[col.dataIndex] = col;
        } else {
            extras.push(col);
        }
    }

    var resultado = [];
    var usadas = {};

    // 1. Mantem colunas tecnicas ocultas com nomes legiveis no menu "Colunas"
    var chavesOcultas = Object.keys(_AG_TITULOS_OCULTOS_MANUTENCAO);
    for (var j = 0; j < chavesOcultas.length; j++) {
        var keyOc = chavesOcultas[j];
        var colOc = porDataIndex[keyOc];
        if (colOc) {
            colOc.hidden = true;
            colOc.header = _AG_TITULOS_OCULTOS_MANUTENCAO[keyOc];
            colOc.text = _AG_TITULOS_OCULTOS_MANUTENCAO[keyOc];
            resultado.push(colOc);
            usadas[keyOc] = true;
        }
    }

    // 2. Insere as 9 colunas visiveis na ordem exata com Cod. Produto antes de Produto e larguras equilibradas
    for (var k = 0; k < _AG_COLUNAS_VISIVEIS_MANUTENCAO.length; k++) {
        var cfg = _AG_COLUNAS_VISIVEIS_MANUTENCAO[k];
        var colVis = porDataIndex[cfg.dataIndex];
        if (!colVis) continue;

        colVis.hidden = false;
        colVis.header = cfg.header;
        colVis.text = cfg.header;
        colVis.width = cfg.width;
        colVis.minWidth = cfg.minWidth;
        if (cfg.sortable !== undefined) {
            colVis.sortable = cfg.sortable;
            colVis.possibleSortStates = ['ASC', 'DESC'];
        }
        if (typeof cfg.renderer === 'function') {
            colVis.renderer = cfg.renderer;
        }

        resultado.push(colVis);
        usadas[cfg.dataIndex] = true;
    }

    // 3. Preserva quaisquer outras colunas nao mapeadas
    for (var m = 0; m < columns.length; m++) {
        var colRest = columns[m];
        if (colRest && (!colRest.dataIndex || !usadas[colRest.dataIndex])) {
            resultado.push(colRest);
        }
    }

    return resultado;
}

function obterColunaManutencaoPorDataIndex(grid, dataIndex) {
    if (!grid || grid.isDestroyed || !dataIndex) return null;
    try {
        var cols = [];
        if (grid.headerCt && grid.headerCt.items && grid.headerCt.items.items) {
            cols = grid.headerCt.items.items;
        } else if (grid.headerCt && typeof grid.headerCt.getGridColumns === 'function') {
            cols = grid.headerCt.getGridColumns() || [];
        } else if (Array.isArray(grid.columns)) {
            cols = grid.columns;
        }
        for (var i = 0; i < cols.length; i++) {
            if (cols[i] && cols[i].dataIndex === dataIndex) {
                return cols[i];
            }
        }
    } catch (e) {}
    return null;
}

function obterColunaCheckboxManutencao(grid) {
    if (!grid || grid.isDestroyed) return null;
    try {
        var cols = [];
        if (grid.headerCt && grid.headerCt.items && grid.headerCt.items.items) {
            cols = grid.headerCt.items.items;
        } else if (grid.headerCt && typeof grid.headerCt.getGridColumns === 'function') {
            cols = grid.headerCt.getGridColumns() || [];
        }
        for (var i = 0; i < cols.length; i++) {
            var c = cols[i];
            if (c && (c.isCheckerHd || (c.cls && String(c.cls).indexOf('x-column-header-checkbox') !== -1))) {
                return c;
            }
        }
    } catch (e) {}
    return null;
}

function reorganizarColunasGridSelecaoManutencaoDatas(grid) {
    if (!grid || grid.isDestroyed || !isGridSelecaoManutencaoDatas(grid)) return;
    try {
        var colProd = obterColunaManutencaoPorDataIndex(grid, 'Produto');
        var colCod = obterColunaManutencaoPorDataIndex(grid, 'IDDoProduto');
        var colCheck = obterColunaCheckboxManutencao(grid);
        var checkerOk = !colCheck || ((colCheck.width || 0) >= 26 || (colCheck.flex || 0) >= 26);

        if (grid._agColunasReorganizadas &&
            checkerOk &&
            colProd && colProd.renderer === renderizarNomeProdutoSemCodigo &&
            colCod && !colCod.hidden && colCod.renderer === renderizarCodigoProdutoManutencao) {
            return;
        }

        var headerCt = grid.headerCt;
        var alterou = false;

        // Garante largura adequada para a coluna de checkbox (evita esmagamento pelo forceFit)
        if (colCheck && !checkerOk) {
            colCheck.minWidth = 26;
            colCheck.maxWidth = 36;
            colCheck.flex = 28;
            colCheck.width = 28;
            if (grid.rendered && typeof colCheck.setWidth === 'function') {
                colCheck.setWidth(28);
            }
            alterou = true;
        }

        // Aplica nomes legiveis as colunas tecnicas ocultas
        var chavesOcultas = Object.keys(_AG_TITULOS_OCULTOS_MANUTENCAO);
        for (var i = 0; i < chavesOcultas.length; i++) {
            var cOc = obterColunaManutencaoPorDataIndex(grid, chavesOcultas[i]);
            if (cOc) {
                var tituloOc = _AG_TITULOS_OCULTOS_MANUTENCAO[chavesOcultas[i]];
                if (cOc.text !== tituloOc) {
                    if (typeof cOc.setText === 'function') cOc.setText(tituloOc);
                    else { cOc.text = tituloOc; cOc.header = tituloOc; }
                }
            }
        }

        // Atualiza propriedades, renderers e larguras das colunas visiveis
        for (var j = 0; j < _AG_COLUNAS_VISIVEIS_MANUTENCAO.length; j++) {
            var cfg = _AG_COLUNAS_VISIVEIS_MANUTENCAO[j];
            var col = obterColunaManutencaoPorDataIndex(grid, cfg.dataIndex);
            if (!col) continue;

            if (col.text !== cfg.header) {
                if (typeof col.setText === 'function') col.setText(cfg.header);
                else { col.text = cfg.header; col.header = cfg.header; }
                alterou = true;
            }
            if (col.hidden) {
                if (typeof col.setVisible === 'function') col.setVisible(true);
                else if (typeof col.show === 'function') col.show();
                else col.hidden = false;
                alterou = true;
            }
            col.minWidth = cfg.minWidth;
            if (col.width !== cfg.width) {
                if (typeof col.setWidth === 'function' && grid.rendered) col.setWidth(cfg.width);
                else col.width = cfg.width;
                alterou = true;
            }
            if (cfg.sortable !== undefined) {
                col.sortable = cfg.sortable;
                col.possibleSortStates = ['ASC', 'DESC'];
            }
            if (typeof cfg.renderer === 'function' && col.renderer !== cfg.renderer) {
                col.renderer = cfg.renderer;
                alterou = true;
            }
        }

        // Garante que Cod. Produto esteja imediatamente antes de Produto no headerCt
        if (headerCt && headerCt.items && typeof headerCt.items.indexOf === 'function' && typeof headerCt.move === 'function' && colCod && colProd) {
            var idxCod = headerCt.items.indexOf(colCod);
            var idxProd = headerCt.items.indexOf(colProd);
            if (idxCod !== -1 && idxProd !== -1 && idxCod !== (idxProd - 1)) {
                var idxDestino = idxCod < idxProd ? (idxProd - 1) : idxProd;
                headerCt.move(idxCod, idxDestino);
                alterou = true;
            }
        }

        grid._agColunasReorganizadas = true;

        if (alterou) {
            if (headerCt && typeof headerCt.updateLayout === 'function') {
                headerCt.updateLayout();
            }
            if (grid.rendered && grid.getView && !grid._agEmRefreshColunas) {
                var v = grid.getView();
                var st = grid.getStore ? grid.getStore() : null;
                if (v && typeof v.refresh === 'function' && st && st.getCount && st.getCount() > 0) {
                    try {
                        grid._agEmRefreshColunas = true;
                        v.refresh();
                    } finally {
                        grid._agEmRefreshColunas = false;
                    }
                }
            }
        }
    } catch (e) {
        console.warn('[ERP Optimizer] Erro ao reorganizar colunas de Manutencao de Datas:', e);
    }
}

function ordenarStoreManutencaoLocal(grid, prop, modo, direction) {
    if (!grid || grid.isDestroyed) return false;
    var store = grid.getStore ? grid.getStore() : null;
    if (!store || !store.data || typeof store.data.sortBy !== 'function') return false;

    var dir = String(direction || 'ASC').toUpperCase() === 'DESC' ? 'DESC' : 'ASC';

    try {
        if (store.sorters && typeof store.sorters.clear === 'function' && typeof store.decodeSorters === 'function') {
            store.sorters.clear();
            store.sorters.addAll(store.decodeSorters([{ property: prop, direction: dir }]));
        }
    } catch (e) {}

    store.data.sortBy(function(r1, r2) {
        return compararProdutoManutencaoDatas(r1, r2, modo, dir);
    });

    store.fireEvent('datachanged', store);
    store.fireEvent('refresh', store);

    var colAlvo = obterColunaManutencaoPorDataIndex(grid, prop);
    if (colAlvo && typeof colAlvo.setSortState === 'function') {
        try {
            colAlvo.setSortState(dir, false, true);
        } catch (e) {}
    }
    return true;
}

function configurarOrdenacaoProdutoManutencaoDatas(grid) {
    if (!grid || grid.isDestroyed) return;
    var store = grid.getStore ? grid.getStore() : null;
    if (!store || store._agOrdemProdutoHooked) return;

    var origSort = store.sort;
    if (typeof origSort !== 'function') return;

    store.sort = function(sorters, direction, where, doSort) {
        var prop = null;
        var dir = 'ASC';

        if (typeof sorters === 'string') {
            prop = sorters;
            dir = direction || 'ASC';
        } else if (Array.isArray(sorters) && sorters.length > 0 && sorters[0]) {
            prop = sorters[0].property;
            dir = sorters[0].direction || 'ASC';
        } else if (sorters && typeof sorters === 'object') {
            prop = sorters.property;
            dir = sorters.direction || 'ASC';
        }

        var count = typeof this.getCount === 'function' ? this.getCount() : 0;
        var total = typeof this.getTotalCount === 'function' ? this.getTotalCount() : (this.totalCount || 0);
        var gridAtual = obterGridSelecaoManutencaoDatas() || grid;

        // Coluna "Cód. Produto" (IDDoProduto / IdRefDoProduto): ordena localmente pelo codigo natural
        if (prop === 'IDDoProduto' || prop === 'IdRefDoProduto') {
            if (count > 0 && ordenarStoreManutencaoLocal(gridAtual, prop, 'codigo', dir)) {
                return;
            }
        }

        // Coluna "Produto": quando todos os registros ja estao carregados na pagina atual, ordena localmente por nome sem recarregar do servidor
        if (prop === 'Produto' && count > 0 && count >= total) {
            if (ordenarStoreManutencaoLocal(gridAtual, 'Produto', 'descricao', dir)) {
                return;
            }
        }

        return origSort.apply(this, arguments);
    };
    store._agOrdemProdutoHooked = true;
}

function configurarGridSelecaoManutencaoDatas(grid) {
    if (!grid || grid.isDestroyed || !isGridSelecaoManutencaoDatas(grid)) return;

    try {
        reorganizarColunasGridSelecaoManutencaoDatas(grid);
        configurarOrdenacaoProdutoManutencaoDatas(grid);

        // 1. Toolbar Superior (Filtro Doc. / Cód. Auxiliar somente)
        var topTb = grid.getDockedItems ? grid.getDockedItems('toolbar[dock="top"]')[0] : (grid.down ? grid.down('toolbar[dock="top"]') : null);
        if (topTb) {
            var chk = topTb.down ? topTb.down('#chkPesquisarDocAuxSomente') : null;
            var isDocAuxAtivo = (sessionStorage.getItem('PESQUISAR_DOC_AUX_SOMENTE') || localStorage.getItem('PESQUISAR_DOC_AUX_SOMENTE')) === 'true';

            if (!chk) {
                if (!topTb.down('#sepDocAuxTop')) {
                    topTb.add({
                        xtype: 'tbseparator',
                        itemId: 'sepDocAuxTop'
                    });
                }

                chk = Ext.create('Ext.form.field.Checkbox', {
                    itemId: 'chkPesquisarDocAuxSomente',
                    boxLabel: 'Doc. / Cód. Auxiliar somente',
                    tooltip: 'Quando marcado, a busca considera apenas o Documento ou Código Auxiliar (desconsidera produto, estágio, item)',
                    checked: isDocAuxAtivo,
                    width: 210,
                    cls: 'ag-checkbox-extjs',
                    listeners: {
                        change: function(campo, novoValor) {
                            var valStr = String(!!novoValor);
                            sessionStorage.setItem('PESQUISAR_DOC_AUX_SOMENTE', valStr);
                            localStorage.setItem('PESQUISAR_DOC_AUX_SOMENTE', valStr);

                            var g = campo.up('grid') || obterGridSelecaoManutencaoDatas();
                            if (g) {
                                var sf = g.textField || (g.down ? g.down('[name=searchField]') : null);
                                if (sf && sf.getValue && sf.getValue().trim() !== '') {
                                    if (typeof sf.onTrigger2Click === 'function') {
                                        sf.onTrigger2Click();
                                    }
                                } else {
                                    var pt = g.down ? g.down('pagingtoolbar') : null;
                                    if (pt && typeof pt.doRefresh === 'function') {
                                        pt.doRefresh();
                                    } else if (g.getStore) {
                                        g.getStore().loadPage(1);
                                    }
                                }
                            }
                        }
                    }
                });

                topTb.add(chk);

                if (!topTb.down('#sepImportarCsvTop')) {
                    topTb.add({
                        xtype: 'tbseparator',
                        itemId: 'sepImportarCsvTop'
                    });
                }

                var btnImportarCsv = topTb.down ? topTb.down('#btnImportarCsvManutencao') : null;
                if (!btnImportarCsv) {
                    btnImportarCsv = Ext.create('Ext.button.Button', {
                        itemId: 'btnImportarCsvManutencao',
                        text: 'Importar Lista / CSV',
                        tooltip: 'Importar arquivo CSV ou colar lista de OPs e Itens para alteracao de datas em massa',
                        cls: 'ag-btn-extjs ag-btn-destaque-csv',
                        handler: function() {
                            abrirModalImportacaoCsvManutencaoDatas(grid);
                        }
                    });
                    topTb.add(btnImportarCsv);
                }
                if (topTb.updateLayout) topTb.updateLayout();
            } else {
                if (chk.getValue() !== isDocAuxAtivo) {
                    chk.suspendEvents(false);
                    chk.setValue(isDocAuxAtivo);
                    chk.resumeEvents();
                }

                var btnExistente = topTb.down ? topTb.down('#btnImportarCsvManutencao') : null;
                if (!btnExistente) {
                    if (!topTb.down('#sepImportarCsvTop')) {
                        topTb.add({
                            xtype: 'tbseparator',
                            itemId: 'sepImportarCsvTop'
                        });
                    }
                    var btnNovo = Ext.create('Ext.button.Button', {
                        itemId: 'btnImportarCsvManutencao',
                        text: 'Importar Lista / CSV',
                        tooltip: 'Importar arquivo CSV ou colar lista de OPs e Itens para alteracao de datas em massa',
                        cls: 'ag-btn-extjs ag-btn-destaque-csv',
                        handler: function() {
                            abrirModalImportacaoCsvManutencaoDatas(grid);
                        }
                    });
                    topTb.add(btnNovo);
                    if (topTb.updateLayout) topTb.updateLayout();
                }
            }

            // Remove botao antigo "Ordenar Produto" e separador caso estejam presentes na toolbar
            var btnOrdemAntigo = topTb.down ? topTb.down('#btnOrdenarProdutoManutencao') : null;
            var sepOrdemAntigo = topTb.down ? topTb.down('#sepOrdenarProdutoTop') : null;
            if (btnOrdemAntigo || sepOrdemAntigo) {
                if (sepOrdemAntigo) try { topTb.remove(sepOrdemAntigo, true); } catch (e) {}
                if (btnOrdemAntigo) try { topTb.remove(btnOrdemAntigo, true); } catch (e) {}
                if (topTb.updateLayout) topTb.updateLayout();
            }
        }

        // 2. Toolbar Inferior (Seletor de Quantidade de Itens por Página: 30 padrão, 50, 100, 150, 200, 500)
        var pt = grid.getDockedItems ? grid.getDockedItems('pagingtoolbar')[0] : (grid.down ? grid.down('pagingtoolbar') : null);
        if (pt) {
            var cbo = pt.down ? pt.down('#cboQtdItensPorPaginaManutencao') : null;
            var valorSalvo = parseInt(sessionStorage.getItem('MANUTENCAO_DATAS_PAGE_SIZE') || localStorage.getItem('MANUTENCAO_DATAS_PAGE_SIZE'), 10);
            var opcoesValidas = [30, 50, 100, 150, 200, 500];
            var valorInicial = opcoesValidas.indexOf(valorSalvo) !== -1 ? valorSalvo : 30;

            grid.pageSize = valorInicial;
            var st = grid.getStore ? grid.getStore() : null;
            if (st) {
                st.pageSize = valorInicial;
                if (st.proxy) {
                    st.proxy.extraParams = st.proxy.extraParams || {};
                    st.proxy.extraParams.limit = valorInicial;
                }
            }
            pt.pageSize = valorInicial;
            if (pt.store) pt.store.pageSize = valorInicial;

            if (!cbo) {
                var refreshBtn = pt.child ? pt.child('#refresh') : null;
                var insertIdx = refreshBtn ? (pt.items.indexOf(refreshBtn) + 1) : -1;

                var sep = Ext.create('Ext.toolbar.Separator', {
                    itemId: 'sepPagingManutencao'
                });

                var lbl = Ext.create('Ext.toolbar.TextItem', {
                    itemId: 'lblPagingManutencao',
                    text: 'Itens por página:',
                    style: 'margin-left: 6px; margin-right: 4px; font-size: 11px; color: #15428b; font-family: tahoma, arial, verdana, sans-serif; font-weight: normal; vertical-align: middle;'
                });

                cbo = Ext.create('Ext.form.field.ComboBox', {
                    itemId: 'cboQtdItensPorPaginaManutencao',
                    width: 65,
                    store: opcoesValidas,
                    value: valorInicial,
                    editable: false,
                    queryMode: 'local',
                    triggerAction: 'all',
                    listeners: {
                        change: function(combo, novoValor) {
                            var n = parseInt(novoValor, 10);
                            if (!n || isNaN(n)) return;
                            sessionStorage.setItem('MANUTENCAO_DATAS_PAGE_SIZE', String(n));
                            localStorage.setItem('MANUTENCAO_DATAS_PAGE_SIZE', String(n));

                            var g = combo.up('grid') || obterGridSelecaoManutencaoDatas();
                            if (g) {
                                g.pageSize = n;
                                var store = g.getStore ? g.getStore() : null;
                                if (store) {
                                    store.pageSize = n;
                                    if (store.proxy) {
                                        store.proxy.extraParams = store.proxy.extraParams || {};
                                        store.proxy.extraParams.limit = n;
                                    }
                                    store.currentPage = 1;
                                    store.loadPage(1);
                                }
                                var ptoolbar = g.down ? g.down('pagingtoolbar') : null;
                                if (ptoolbar) {
                                    ptoolbar.pageSize = n;
                                    if (ptoolbar.store) ptoolbar.store.pageSize = n;
                                }
                            }
                        }
                    }
                });

                if (insertIdx !== -1) {
                    pt.insert(insertIdx, sep);
                    pt.insert(insertIdx + 1, lbl);
                    pt.insert(insertIdx + 2, cbo);
                } else {
                    pt.add(sep);
                    pt.add(lbl);
                    pt.add(cbo);
                }
                if (pt.updateLayout) pt.updateLayout();
            } else {
                if (cbo.getValue() !== valorInicial) {
                    cbo.suspendEvents(false);
                    cbo.setValue(valorInicial);
                    cbo.resumeEvents();
                }
            }
        }
    } catch(e) {}
}

// --------------------------------------------------------------------------
// 6.3.3 Histórico de Alterações de Datas - Ordenação Local e Linha do Tempo
// --------------------------------------------------------------------------

var AG_HIST_MODO_STORAGE_KEY = 'HIST_DATAS_MODO_VISUALIZACAO';
var AG_HIST_PAGE_SIZE = 500;

function isGridHistoricoManutencaoDatas(grid) {
    if (!grid || grid.isDestroyed) return false;
    try {
        if (grid.itemId === 'listaDelogDoDocumentoSelecionado' || grid.itemid === 'listaDelogDoDocumentoSelecionado') return true;
        if (grid.xtype === 'ListViewDeHistoricoDeManutencaoDatas') return true;
        if (typeof grid.isXType === 'function' && grid.isXType('ListViewDeHistoricoDeManutencaoDatas')) return true;

        var store = grid.getStore ? grid.getStore() : grid.store;
        if (store) {
            var modelName = (store.model && store.model.$className) ? String(store.model.$className) : '';
            if (modelName.indexOf('ProjecaoDeLogDeItemDeMovimentacao') !== -1) return true;
            var url = (store.proxy && store.proxy.url) ? String(store.proxy.url) : '';
            if (url.indexOf('ListarLogDoDocumento') !== -1 || url.indexOf('HistoricoDeManutencaoDeDatas') !== -1) {
                return true;
            }
        }
    } catch (e) {}
    return false;
}

function obterGridHistoricoManutencaoDatas() {
    if (!window.Ext) return null;
    try {
        if (window.Ext.ComponentQuery) {
            var encontrados = window.Ext.ComponentQuery.query('[itemid="listaDelogDoDocumentoSelecionado"], ListViewDeHistoricoDeManutencaoDatas') || [];
            for (var i = 0; i < encontrados.length; i++) {
                if (isGridHistoricoManutencaoDatas(encontrados[i])) return encontrados[i];
            }
        }
        if (window.Ext.ComponentManager && window.Ext.ComponentManager.each) {
            var achado = null;
            window.Ext.ComponentManager.each(function(id, cmp) {
                if (!achado && isGridHistoricoManutencaoDatas(cmp)) achado = cmp;
            });
            return achado;
        }
    } catch (e) {}
    return null;
}

function classificarTipoDataHistorico(nomeColunaParaGrid, nomeColuna) {
    var texto = String(nomeColunaParaGrid || nomeColuna || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    if (texto.indexOf('inicio') !== -1) return 'inicio';
    if (texto.indexOf('termino') !== -1 || texto.indexOf('fim') !== -1) return 'termino';
    return 'outro';
}

function extrairTimestampHistorico(valor) {
    if (valor === null || valor === undefined || valor === '') return null;
    if (valor instanceof Date) {
        return isNaN(valor.getTime()) ? null : valor.getTime();
    }
    if (typeof valor === 'number') {
        return isNaN(valor) ? null : valor;
    }

    var texto = String(valor).trim();
    if (!texto) return null;

    var matchMsDate = texto.match(/\/Date\((-?\d+)(?:[+-]\d{4})?\)\//);
    if (matchMsDate) {
        var ms = parseInt(matchMsDate[1], 10);
        return isNaN(ms) ? null : ms;
    }

    var matchIso = texto.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (matchIso) {
        var dtIso = new Date(
            parseInt(matchIso[1], 10),
            parseInt(matchIso[2], 10) - 1,
            parseInt(matchIso[3], 10),
            matchIso[4] ? parseInt(matchIso[4], 10) : 0,
            matchIso[5] ? parseInt(matchIso[5], 10) : 0,
            matchIso[6] ? parseInt(matchIso[6], 10) : 0
        );
        return isNaN(dtIso.getTime()) ? null : dtIso.getTime();
    }

    var matchBrHora = texto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (matchBrHora) {
        var anoBr = parseInt(matchBrHora[3], 10);
        if (anoBr < 100) anoBr += 2000;
        var dtBr = new Date(
            anoBr,
            parseInt(matchBrHora[2], 10) - 1,
            parseInt(matchBrHora[1], 10),
            matchBrHora[4] ? parseInt(matchBrHora[4], 10) : 0,
            matchBrHora[5] ? parseInt(matchBrHora[5], 10) : 0,
            matchBrHora[6] ? parseInt(matchBrHora[6], 10) : 0
        );
        return isNaN(dtBr.getTime()) ? null : dtBr.getTime();
    }

    var dtFallback = converterDataBr(texto);
    return dtFallback ? dtFallback.getTime() : null;
}

function formatarDataAlteracaoHistorico(valor, incluirHora) {
    var ts = extrairTimestampHistorico(valor);
    if (ts === null) return String(valor || '').trim();
    var d = new Date(ts);
    if (isNaN(d.getTime())) return String(valor || '').trim();

    function pad2(n) { return n < 10 ? '0' + n : String(n); }
    var dataFmt = pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
    if (incluirHora && (d.getHours() !== 0 || d.getMinutes() !== 0)) {
        return dataFmt + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }
    return dataFmt;
}

function calcularDeltaDiasHistorico(anteriorStr, atualStr) {
    var dtAtual = converterDataBr(atualStr);
    if (!dtAtual) return null;

    var dtAnt = converterDataBr(anteriorStr);
    if (!dtAnt) {
        return { texto: 'Nova data', tipo: 'definido', dias: null };
    }

    var utcAtual = Date.UTC(dtAtual.getFullYear(), dtAtual.getMonth(), dtAtual.getDate());
    var utcAnt = Date.UTC(dtAnt.getFullYear(), dtAnt.getMonth(), dtAnt.getDate());
    var diffDias = Math.round((utcAtual - utcAnt) / 86400000);

    if (diffDias > 0) {
        return {
            texto: '+' + diffDias + (diffDias === 1 ? ' dia' : ' dias'),
            tipo: 'adiado',
            dias: diffDias
        };
    }
    if (diffDias < 0) {
        return {
            texto: diffDias + (diffDias === -1 ? ' dia' : ' dias'),
            tipo: 'antecipado',
            dias: diffDias
        };
    }
    return { texto: 'Sem mudanca', tipo: 'igual', dias: 0 };
}

function obterNumeroItemOrdenacaoHistorico(item) {
    var numRaw = obterCampoRegistroManutencao(item, 'NumeroDoItem');
    var num = (numRaw !== null && numRaw !== undefined && numRaw !== '') ? Number(numRaw) : NaN;
    var subRaw = obterCampoRegistroManutencao(item, 'NumeroDoSubItem');
    var sub = (subRaw !== null && subRaw !== undefined && subRaw !== '') ? Number(subRaw) : NaN;

    if (isNaN(num)) {
        var strItem = String(obterCampoRegistroManutencao(item, 'NumeroItemESubitem') || '').trim();
        if (strItem) {
            var partes = strItem.split('.');
            num = parseFloat(partes[0]);
            if (isNaN(sub) && partes.length > 1) sub = parseFloat(partes[1]);
        }
    }
    return {
        num: isNaN(num) ? 0 : num,
        sub: isNaN(sub) ? 0 : sub
    };
}

function compararRegistrosHistoricoDatas(recA, recB, prop, direction) {
    var mult = String(direction || 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
    var campo = prop || 'NumeroItemESubitem';
    var cmp = 0;

    function compararDesempate() {
        var iA = obterNumeroItemOrdenacaoHistorico(recA);
        var iB = obterNumeroItemOrdenacaoHistorico(recB);
        if (iA.num !== iB.num) return iA.num - iB.num;
        if (iA.sub !== iB.sub) return iA.sub - iB.sub;

        var tsA = extrairTimestampHistorico(obterCampoRegistroManutencao(recA, 'DataAlteracao')) || 0;
        var tsB = extrairTimestampHistorico(obterCampoRegistroManutencao(recB, 'DataAlteracao')) || 0;
        if (tsA !== tsB) return tsB - tsA;

        var idA = Number(obterCampoRegistroManutencao(recA, 'ID')) || 0;
        var idB = Number(obterCampoRegistroManutencao(recB, 'ID')) || 0;
        return idA - idB;
    }

    if (campo === 'NumeroItemESubitem' || campo === 'NumeroDoItem') {
        var nA = obterNumeroItemOrdenacaoHistorico(recA);
        var nB = obterNumeroItemOrdenacaoHistorico(recB);
        cmp = nA.num - nB.num;
        if (cmp === 0) cmp = nA.sub - nB.sub;
        if (cmp !== 0) return cmp * mult;
        return compararDesempate();
    }

    if (campo === '__CodProdutoHist' || campo === 'IDDoProduto' || campo === 'IdRefDoProduto') {
        cmp = compararProdutoManutencaoDatas(recA, recB, 'codigo', direction);
        return cmp !== 0 ? cmp : compararDesempate();
    }

    if (campo === 'Produto' || campo === 'NomeDoProduto') {
        cmp = compararProdutoManutencaoDatas(recA, recB, 'descricao', direction);
        return cmp !== 0 ? cmp : compararDesempate();
    }

    if (campo === 'DataAlteracao') {
        var tAltA = extrairTimestampHistorico(obterCampoRegistroManutencao(recA, 'DataAlteracao'));
        var tAltB = extrairTimestampHistorico(obterCampoRegistroManutencao(recB, 'DataAlteracao'));
        if (tAltA === null && tAltB === null) return compararDesempate();
        if (tAltA === null) return 1;
        if (tAltB === null) return -1;
        if (tAltA !== tAltB) return (tAltA - tAltB) * mult;
        return compararDesempate();
    }

    if (campo === 'ValorAnteriorParaGrid' || campo === 'ValorAtualParaGrid' || campo === 'ValorAnterior' || campo === 'ValorAtual') {
        var dA = converterDataBr(obterCampoRegistroManutencao(recA, campo));
        var dB = converterDataBr(obterCampoRegistroManutencao(recB, campo));
        var msA = dA ? dA.getTime() : null;
        var msB = dB ? dB.getTime() : null;
        if (msA === null && msB === null) return compararDesempate();
        if (msA === null) return 1;
        if (msB === null) return -1;
        if (msA !== msB) return (msA - msB) * mult;
        return compararDesempate();
    }

    var sA = String(obterCampoRegistroManutencao(recA, campo) || '').trim();
    var sB = String(obterCampoRegistroManutencao(recB, campo) || '').trim();
    if (!sA && !sB) return compararDesempate();
    if (!sA) return 1;
    if (!sB) return -1;
    cmp = compararStringsNaturaisManutencao(sA, sB);
    return cmp !== 0 ? cmp * mult : compararDesempate();
}

function construirLinhaDoTempoHistoricoDatas(registros, ordemRecentePrimeiro) {
    var recentePrimeiro = ordemRecentePrimeiro !== false;
    var gruposPorItem = {};
    var ordemChaves = [];
    var usuariosSet = {};

    (registros || []).forEach(function(rec) {
        if (!rec) return;
        var infoNum = obterNumeroItemOrdenacaoHistorico(rec);
        var itemLabelRaw = obterCampoRegistroManutencao(rec, 'NumeroItemESubitem');
        var itemLabel = (itemLabelRaw !== null && itemLabelRaw !== undefined && String(itemLabelRaw).trim() !== '')
            ? String(itemLabelRaw).trim()
            : (infoNum.sub ? (infoNum.num + '.' + infoNum.sub) : String(infoNum.num || '-'));

        var codInfo = extrairCodigoProdutoManutencao(rec);
        var codExibicao = codInfo.cod + (codInfo.ref ? '.' + codInfo.ref : '');
        var descricao = extrairDescricaoProdutoManutencao(rec) || String(obterCampoRegistroManutencao(rec, 'Produto') || '').trim();
        var itemKey = infoNum.num + '|' + infoNum.sub + '|' + codExibicao + '|' + descricao;

        if (!gruposPorItem[itemKey]) {
            gruposPorItem[itemKey] = {
                itemKey: itemKey,
                numItem: infoNum.num,
                subItem: infoNum.sub,
                itemLabel: itemLabel,
                codProduto: codExibicao,
                descricao: descricao,
                eventosRaw: [],
                passos: [],
                totalAlteracoes: 0,
                inicioAtual: '',
                terminoAtual: '',
                ultimaDataTs: 0,
                ultimaDataLabel: '',
                usuarios: {}
            };
            ordemChaves.push(itemKey);
        }

        var dataAltRaw = obterCampoRegistroManutencao(rec, 'DataAlteracao');
        var dataAltTs = extrairTimestampHistorico(dataAltRaw) || 0;
        var dataAltDia = formatarDataAlteracaoHistorico(dataAltRaw, false);
        var dataAltLabel = formatarDataAlteracaoHistorico(dataAltRaw, true);
        var nomeColuna = String(obterCampoRegistroManutencao(rec, 'NomeDaColunaParaGrid') || obterCampoRegistroManutencao(rec, 'NomeDaColuna') || '').trim();
        var tipoColuna = classificarTipoDataHistorico(nomeColuna, obterCampoRegistroManutencao(rec, 'NomeDaColuna'));
        var valorAnterior = String(obterCampoRegistroManutencao(rec, 'ValorAnteriorParaGrid') || '').trim();
        var valorAtual = String(obterCampoRegistroManutencao(rec, 'ValorAtualParaGrid') || '').trim();
        var motivo = String(obterCampoRegistroManutencao(rec, 'Motivo') || '').trim();
        var usuario = String(obterCampoRegistroManutencao(rec, 'CodigoDoUsuario') || '').trim();
        var observacao = String(obterCampoRegistroManutencao(rec, 'Observacao') || '').trim();
        var idReg = Number(obterCampoRegistroManutencao(rec, 'ID')) || 0;

        if (usuario) {
            usuariosSet[usuario] = true;
            gruposPorItem[itemKey].usuarios[usuario] = true;
        }

        gruposPorItem[itemKey].eventosRaw.push({
            id: idReg,
            dataAltTs: dataAltTs,
            dataAltDia: dataAltDia,
            dataAltLabel: dataAltLabel,
            nomeColuna: nomeColuna || 'Data',
            tipoColuna: tipoColuna,
            valorAnterior: valorAnterior,
            valorAtual: valorAtual,
            delta: calcularDeltaDiasHistorico(valorAnterior, valorAtual),
            motivo: motivo,
            usuario: usuario,
            observacao: observacao
        });
    });

    var itens = ordemChaves.map(function(k) { return gruposPorItem[k]; });
    itens.sort(function(a, b) {
        if (a.numItem !== b.numItem) return a.numItem - b.numItem;
        if (a.subItem !== b.subItem) return a.subItem - b.subItem;
        return compararStringsNaturaisManutencao(a.codProduto || a.descricao, b.codProduto || b.descricao);
    });

    var totalPassosGlobal = 0;
    var totalRegistrosGlobal = 0;

    itens.forEach(function(item) {
        item.eventosRaw.sort(function(a, b) {
            if (a.dataAltTs !== b.dataAltTs) return a.dataAltTs - b.dataAltTs;
            return a.id - b.id;
        });

        var passosCrono = [];
        var passoAtual = null;

        item.eventosRaw.forEach(function(ev) {
            totalRegistrosGlobal++;
            item.totalAlteracoes++;
            if (ev.tipoColuna === 'inicio' && ev.valorAtual) item.inicioAtual = ev.valorAtual;
            if (ev.tipoColuna === 'termino' && ev.valorAtual) item.terminoAtual = ev.valorAtual;
            if (ev.dataAltTs >= item.ultimaDataTs) {
                item.ultimaDataTs = ev.dataAltTs;
                item.ultimaDataLabel = ev.dataAltLabel;
            }

            var podeParear = Boolean(
                passoAtual &&
                (ev.tipoColuna === 'inicio' || ev.tipoColuna === 'termino') &&
                !passoAtual.tiposUsados[ev.tipoColuna] &&
                passoAtual.dataAltDia === ev.dataAltDia &&
                passoAtual.dataAltLabel === ev.dataAltLabel &&
                passoAtual.usuario === ev.usuario &&
                passoAtual.motivo === ev.motivo &&
                passoAtual.observacao === ev.observacao
            );

            if (podeParear) {
                passoAtual.alteracoes.push(ev);
                passoAtual.tiposUsados[ev.tipoColuna] = true;
            } else {
                passoAtual = {
                    dataAltTs: ev.dataAltTs,
                    dataAltDia: ev.dataAltDia,
                    dataAltLabel: ev.dataAltLabel,
                    usuario: ev.usuario,
                    motivo: ev.motivo,
                    observacao: ev.observacao,
                    alteracoes: [ev],
                    tiposUsados: {}
                };
                if (ev.tipoColuna !== 'outro') {
                    passoAtual.tiposUsados[ev.tipoColuna] = true;
                }
                passosCrono.push(passoAtual);
            }
        });

        var ordemTipo = { inicio: 1, termino: 2, outro: 3 };
        passosCrono.forEach(function(p) {
            p.alteracoes.sort(function(a, b) {
                return (ordemTipo[a.tipoColuna] || 3) - (ordemTipo[b.tipoColuna] || 3);
            });
        });

        item.passos = recentePrimeiro ? passosCrono.slice().reverse() : passosCrono;
        item.usuariosLista = Object.keys(item.usuarios).sort(compararStringsNaturaisManutencao);
        totalPassosGlobal += item.passos.length;
    });

    return {
        itens: itens,
        usuariosDisponiveis: Object.keys(usuariosSet).sort(compararStringsNaturaisManutencao),
        totalItens: itens.length,
        totalPassos: totalPassosGlobal,
        totalRegistros: totalRegistrosGlobal
    };
}

function transformarDefinicaoColunasHistoricoDatas(colunasOriginais) {
    if (!Array.isArray(colunasOriginais)) return colunasOriginais;
    var jaTemCodProduto = colunasOriginais.some(function(col) {
        return col && (col.dataIndex === '__CodProdutoHist' || col.header === 'Cód. Produto');
    });

    var larguraPorDataIndex = {
        NumeroItemESubitem: 55,
        DataAlteracao: 95,
        NomeDaColunaParaGrid: 165,
        ValorAnteriorParaGrid: 95,
        ValorAtualParaGrid: 95,
        Motivo: 155,
        CodigoDoUsuario: 95,
        Observacao: 140
    };

    var novasColunas = [];
    colunasOriginais.forEach(function(col) {
        if (!col) return;
        var clone = Object.assign({}, col);
        var di = clone.dataIndex;

        if (!clone.hidden) {
            clone.sortable = true;
        }
        if (larguraPorDataIndex[di]) {
            clone.width = larguraPorDataIndex[di];
        }
        if (di === 'NumeroItemESubitem') {
            clone.align = 'center';
        }
        if (di === 'Produto') {
            if (!jaTemCodProduto) {
                novasColunas.push({
                    header: 'Cód. Produto',
                    text: 'Cód. Produto',
                    dataIndex: '__CodProdutoHist',
                    width: 115,
                    sortable: true,
                    renderer: renderizarCodigoProdutoManutencao
                });
            }
            delete clone.width;
            clone.flex = 1;
            clone.minWidth = 220;
            clone.renderer = renderizarNomeProdutoSemCodigo;
        }
        if (di === 'Observacao') {
            delete clone.width;
            clone.flex = 0.65;
            clone.minWidth = 120;
        }

        novasColunas.push(clone);
    });

    return novasColunas;
}

function obterColunaHistoricoPorDataIndex(grid, prop) {
    if (!grid || !prop) return null;
    try {
        var cols = (grid.headerCt && typeof grid.headerCt.getGridColumns === 'function')
            ? grid.headerCt.getGridColumns()
            : (grid.columns || []);
        for (var i = 0; i < cols.length; i++) {
            if (cols[i] && cols[i].dataIndex === prop) return cols[i];
        }
    } catch (e) {}
    return null;
}

function ordenarStoreHistoricoLocal(grid, prop, direction) {
    if (!grid || grid.isDestroyed) return false;
    var store = grid.getStore ? grid.getStore() : null;
    if (!store || !store.data || typeof store.data.sortBy !== 'function') return false;

    var dir = String(direction || 'ASC').toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
    store.remoteSort = false;

    var cmpFn = function(r1, r2) {
        return compararRegistrosHistoricoDatas(r1, r2, prop, dir);
    };

    try {
        if (store.sorters && typeof store.sorters.clear === 'function' && typeof store.decodeSorters === 'function') {
            store.sorters.clear();
            store.sorters.addAll(store.decodeSorters([{ property: prop, direction: dir }]));
        }
    } catch (e) {}

    if (store.snapshot && typeof store.snapshot.sortBy === 'function') {
        store.snapshot.sortBy(cmpFn);
    }
    store.data.sortBy(cmpFn);

    store.fireEvent('datachanged', store);
    store.fireEvent('refresh', store);

    try {
        var cols = (grid.headerCt && typeof grid.headerCt.getGridColumns === 'function')
            ? grid.headerCt.getGridColumns()
            : (grid.columns || []);
        cols.forEach(function(col) {
            if (!col || typeof col.setSortState !== 'function') return;
            if (col.dataIndex === prop) {
                col.setSortState(dir, false, true);
            } else if (col.sortState) {
                col.setSortState(null, true, true);
            }
        });
    } catch (e) {}
    return true;
}

function configurarOrdenacaoGridHistoricoDatas(grid) {
    if (!grid || grid.isDestroyed) return;
    var store = grid.getStore ? grid.getStore() : null;
    if (!store) return;

    store.remoteSort = false;
    store.pageSize = AG_HIST_PAGE_SIZE;
    if (store.proxy) {
        store.proxy.extraParams = store.proxy.extraParams || {};
        store.proxy.extraParams.limit = AG_HIST_PAGE_SIZE;
    }

    if (store._agHistSortHooked) return;
    var origSort = store.sort;
    if (typeof origSort !== 'function') return;

    store.sort = function(sorters, direction) {
        var prop = null;
        var dir = 'ASC';

        if (typeof sorters === 'string') {
            prop = sorters;
            dir = direction || 'ASC';
        } else if (Array.isArray(sorters) && sorters.length > 0 && sorters[0]) {
            prop = sorters[0].property;
            dir = sorters[0].direction || direction || 'ASC';
        } else if (sorters && typeof sorters === 'object') {
            prop = sorters.property;
            dir = sorters.direction || direction || 'ASC';
        }

        if (!prop && this.sorters && this.sorters.first && this.sorters.first()) {
            var primeiro = this.sorters.first();
            prop = primeiro.property;
            dir = primeiro.direction || 'ASC';
        }

        this.remoteSort = false;
        var gridAtual = (!grid.isDestroyed ? grid : null) || obterGridHistoricoManutencaoDatas();
        if (gridAtual && prop) {
            if (ordenarStoreHistoricoLocal(gridAtual, prop, dir)) {
                return;
            }
        }
        return origSort.apply(this, arguments);
    };
    store._agHistSortHooked = true;
}

function atualizarContadorTabelaHistorico(grid) {
    if (!grid || grid.isDestroyed) return;
    var tb = grid.down ? grid.down('#tbFiltroHistoricoLocal') : null;
    if (!tb) return;
    var lbl = tb.down ? tb.down('#lblQtdRegistrosHistoricoTabela') : null;
    var store = grid.getStore ? grid.getStore() : null;
    if (!lbl || !store) return;

    var visiveis = typeof store.getCount === 'function' ? store.getCount() : 0;
    var total = store.snapshot ? store.snapshot.getCount() : visiveis;
    var txt = visiveis === total
        ? (total + (total === 1 ? ' registro' : ' registros'))
        : (visiveis + ' de ' + total + ' registros');
    if (typeof lbl.setText === 'function') lbl.setText(txt);
}

function aplicarFiltroLocalTabelaHistorico(grid, termo) {
    if (!grid || grid.isDestroyed) return;
    var store = grid.getStore ? grid.getStore() : null;
    if (!store) return;

    var limpo = String(termo || '').trim().toLowerCase();
    try {
        if (typeof store.clearFilter === 'function') {
            store.clearFilter(true);
        }
        if (limpo && typeof store.filterBy === 'function') {
            store.filterBy(function(rec) {
                var codInfo = extrairCodigoProdutoManutencao(rec);
                var campos = [
                    obterCampoRegistroManutencao(rec, 'NumeroItemESubitem'),
                    codInfo.cod,
                    codInfo.ref,
                    obterCampoRegistroManutencao(rec, 'Produto'),
                    formatarDataAlteracaoHistorico(obterCampoRegistroManutencao(rec, 'DataAlteracao'), true),
                    obterCampoRegistroManutencao(rec, 'NomeDaColunaParaGrid'),
                    obterCampoRegistroManutencao(rec, 'ValorAnteriorParaGrid'),
                    obterCampoRegistroManutencao(rec, 'ValorAtualParaGrid'),
                    obterCampoRegistroManutencao(rec, 'Motivo'),
                    obterCampoRegistroManutencao(rec, 'CodigoDoUsuario'),
                    obterCampoRegistroManutencao(rec, 'Observacao')
                ];
                return campos.join(' ').toLowerCase().indexOf(limpo) !== -1;
            });
        } else if (typeof store.fireEvent === 'function') {
            store.fireEvent('datachanged', store);
            store.fireEvent('refresh', store);
        }
    } catch (e) {}

    atualizarContadorTabelaHistorico(grid);
}

function obterModoVisualizacaoHistoricoDatas() {
    try {
        var salvo = localStorage.getItem(AG_HIST_MODO_STORAGE_KEY);
        if (salvo === 'tabela' || salvo === 'timeline') return salvo;
    } catch (e) {}
    return 'timeline';
}

function salvarModoVisualizacaoHistoricoDatas(modo) {
    try {
        localStorage.setItem(AG_HIST_MODO_STORAGE_KEY, modo === 'tabela' ? 'tabela' : 'timeline');
    } catch (e) {}
}

function gerarHtmlCardsTimelineHistorico(modelo, filtros, collapsedMap) {
    var busca = String((filtros && filtros.busca) || '').trim().toLowerCase();
    var filtroItem = String((filtros && filtros.itemKey) || '').trim();
    var filtroUsuario = String((filtros && filtros.usuario) || '').trim();

    var itensFiltrados = (modelo.itens || []).filter(function(item) {
        if (filtroItem && item.itemKey !== filtroItem) return false;
        if (filtroUsuario && !item.usuarios[filtroUsuario]) return false;
        if (!busca) return true;

        var textoItem = [item.itemLabel, item.codProduto, item.descricao, item.inicioAtual, item.terminoAtual].join(' ').toLowerCase();
        if (textoItem.indexOf(busca) !== -1) return true;

        return (item.passos || []).some(function(p) {
            var textoPasso = [p.dataAltLabel, p.usuario, p.motivo, p.observacao].join(' ').toLowerCase();
            if (textoPasso.indexOf(busca) !== -1) return true;
            return (p.alteracoes || []).some(function(alt) {
                return [alt.nomeColuna, alt.valorAnterior, alt.valorAtual].join(' ').toLowerCase().indexOf(busca) !== -1;
            });
        });
    });

    if (itensFiltrados.length === 0) {
        var msgVazia = (modelo.totalItens === 0)
            ? 'Nenhuma alteracao de data registrada para este documento.'
            : 'Nenhum item encontrado com os filtros aplicados na linha do tempo.';
        return {
            html: '<div class="ag-hist-tl-empty">' + htmlEncodeSeguro(msgVazia) + '</div>',
            statsText: '0 itens exibidos'
        };
    }

    var passosExibidos = 0;
    var htmlPartes = [];

    itensFiltrados.forEach(function(item) {
        passosExibidos += item.passos.length;
        var recolhido = Boolean(collapsedMap && collapsedMap[item.itemKey]);
        var datasAtuais = [];
        if (item.inicioAtual) datasAtuais.push('Inicio: ' + item.inicioAtual);
        if (item.terminoAtual) datasAtuais.push('Termino: ' + item.terminoAtual);
        var resumoDatas = datasAtuais.length > 0 ? datasAtuais.join(' | ') : 'Sem data atual';

        htmlPartes.push('<div class="ag-hist-item-card" data-item-key="' + htmlEncodeSeguro(item.itemKey) + '">');
        htmlPartes.push('<div class="ag-hist-item-header" title="Clique para expandir ou recolher o historico deste item">');
        htmlPartes.push('<div class="ag-hist-item-title-wrap">');
        htmlPartes.push('<span class="ag-hist-item-toggle">' + (recolhido ? '+' : '-') + '</span>');
        htmlPartes.push('<span class="ag-hist-badge-item">Item ' + htmlEncodeSeguro(item.itemLabel) + '</span>');
        if (item.codProduto) {
            htmlPartes.push('<span class="ag-hist-badge-cod">' + htmlEncodeSeguro(item.codProduto) + '</span>');
        }
        htmlPartes.push('<span class="ag-hist-item-desc" title="' + htmlEncodeSeguro(item.descricao) + '">' + htmlEncodeSeguro(item.descricao || 'Produto sem descricao') + '</span>');
        htmlPartes.push('</div>');
        htmlPartes.push('<div class="ag-hist-item-meta">');
        htmlPartes.push('<span class="ag-hist-pill-atual">' + htmlEncodeSeguro(resumoDatas) + '</span>');
        htmlPartes.push('<span class="ag-hist-pill-qtd">' + item.passos.length + (item.passos.length === 1 ? ' etapa' : ' etapas') + ' / ' + item.totalAlteracoes + ' reg.</span>');
        htmlPartes.push('</div>');
        htmlPartes.push('</div>');

        if (!recolhido) {
            htmlPartes.push('<div class="ag-hist-steps-wrap">');
            item.passos.forEach(function(passo) {
                htmlPartes.push('<div class="ag-hist-step">');
                htmlPartes.push('<div class="ag-hist-step-dot"></div>');
                htmlPartes.push('<div class="ag-hist-step-head">');
                htmlPartes.push('<span class="ag-hist-step-date">' + htmlEncodeSeguro(passo.dataAltLabel || '-') + '</span>');
                if (passo.usuario) {
                    htmlPartes.push('<span class="ag-hist-step-user">' + htmlEncodeSeguro(passo.usuario) + '</span>');
                }
                if (passo.motivo) {
                    htmlPartes.push('<span class="ag-hist-step-motivo">' + htmlEncodeSeguro(passo.motivo) + '</span>');
                }
                htmlPartes.push('</div>');
                htmlPartes.push('<div class="ag-hist-step-body">');

                passo.alteracoes.forEach(function(alt) {
                    htmlPartes.push('<div class="ag-hist-diff-row">');
                    htmlPartes.push('<span class="ag-hist-diff-label">' + htmlEncodeSeguro(alt.nomeColuna) + ':</span>');
                    if (alt.valorAnterior) {
                        htmlPartes.push('<span class="ag-hist-val-old">' + htmlEncodeSeguro(alt.valorAnterior) + '</span>');
                    } else {
                        htmlPartes.push('<span class="ag-hist-val-vazio">Sem data anterior</span>');
                    }
                    htmlPartes.push('<span class="ag-hist-arrow">&rarr;</span>');
                    htmlPartes.push('<span class="ag-hist-val-new">' + htmlEncodeSeguro(alt.valorAtual || '-') + '</span>');
                    if (alt.delta && alt.delta.texto) {
                        htmlPartes.push('<span class="ag-hist-delta ag-hist-delta-' + htmlEncodeSeguro(alt.delta.tipo) + '">' + htmlEncodeSeguro(alt.delta.texto) + '</span>');
                    }
                    htmlPartes.push('</div>');
                });

                if (passo.observacao) {
                    htmlPartes.push('<div class="ag-hist-step-obs"><strong>Obs.:</strong> ' + htmlEncodeSeguro(passo.observacao) + '</div>');
                }
                htmlPartes.push('</div>');
                htmlPartes.push('</div>');
            });
            htmlPartes.push('</div>');
        }
        htmlPartes.push('</div>');
    });

    return {
        html: htmlPartes.join(''),
        statsText: itensFiltrados.length + ' de ' + modelo.totalItens + ' itens | ' + passosExibidos + ' etapas'
    };
}

function calcularDimensoesDisponiveisHistorico(params) {
    var p = params || {};
    var fsRect = p.fieldsetRect || null;
    var viewportH = Number(p.viewportH) || 0;
    var viewportW = Number(p.viewportW) || 0;
    var containerBottom = Number(p.containerBottom) || 0;
    var topY = (fsRect && fsRect.bottom > 0) ? (fsRect.bottom + 4) : 0;

    var bottomLimite = viewportH > 100 ? (viewportH - 46) : 0;
    if (containerBottom > (topY + 120)) {
        bottomLimite = bottomLimite > 0 ? Math.min(containerBottom, bottomLimite) : containerBottom;
    }

    var altura;
    if (topY > 0 && bottomLimite > topY + 120) {
        altura = Math.max(240, Math.floor(bottomLimite - topY - 10));
    } else {
        var baseH = Number(p.editH) || (viewportH > 120 ? viewportH - 120 : 0);
        var fsH = Number(p.fsH) || 62;
        altura = baseH > 150 ? Math.max(260, Math.floor(baseH - fsH - 65)) : 0;
    }

    var largura;
    if (fsRect && fsRect.width > 200) {
        largura = Math.floor(fsRect.width);
    } else {
        var refW = Number(p.tabW) > 100 ? (Number(p.tabW) - 24)
            : (Number(p.editW) > 100 ? (Number(p.editW) - 45)
            : (viewportW > 100 ? (viewportW - 60) : 0));
        largura = refW > 0 ? Math.max(300, Math.floor(refW)) : 0;
    }

    return { width: largura, height: altura };
}

function configurarPainelLinhaDoTempoHistorico(grid) {
    if (!grid || grid.isDestroyed) return;
    var tab = grid.up ? grid.up('[itemid="tabHistoricoDoDocumento"]') : null;
    if (!tab || tab.isDestroyed) return;

    var wrapperPanel = grid.up ? grid.up() : null;
    if (!wrapperPanel || wrapperPanel.isDestroyed) return;

    var docField = tab.down ? tab.down('[itemid="txtNumeroCompletoDocumento"]') : null;
    var headerBox = (docField && docField.ownerCt) ? docField.ownerCt : (tab.down ? tab.down('[itemid="alteracoesNoDocumentoSelecionado"]') : null);
    if (!headerBox || headerBox.isDestroyed) return;

    // 1. Painel da Timeline inserido na aba (layout anchor) fora do panelGMF (layout fit)
    var painelTimeline = tab.down ? tab.down('#painelLinhaDoTempoHistorico') : null;
    if (!painelTimeline) {
        painelTimeline = Ext.create('Ext.Component', {
            itemId: 'painelLinhaDoTempoHistorico',
            anchor: '100%',
            hidden: true,
            autoEl: {
                tag: 'div',
                cls: 'ag-hist-timeline-root',
                html: [
                    '<div class="ag-hist-tl-toolbar">',
                    '  <div class="ag-hist-tl-filter-group">',
                    '    <label for="txtFiltroTimelineHist">Buscar:</label>',
                    '    <input type="text" id="txtFiltroTimelineHist" class="ag-hist-tl-input" placeholder="Item, codigo, produto, motivo, data..." />',
                    '  </div>',
                    '  <div class="ag-hist-tl-filter-group">',
                    '    <label for="selItemTimelineHist">Item:</label>',
                    '    <select id="selItemTimelineHist" class="ag-hist-tl-select"><option value="">Todos os itens</option></select>',
                    '  </div>',
                    '  <div class="ag-hist-tl-filter-group">',
                    '    <label for="selUsuarioTimelineHist">Usuario:</label>',
                    '    <select id="selUsuarioTimelineHist" class="ag-hist-tl-select"><option value="">Todos</option></select>',
                    '  </div>',
                    '  <button type="button" id="btnOrdemTimelineHist" class="ag-hist-tl-btn" data-ordem="recente">Ordem: Mais recentes primeiro</button>',
                    '  <button type="button" id="btnExpandirTudoTimelineHist" class="ag-hist-tl-btn">Expandir tudo</button>',
                    '  <button type="button" id="btnRecolherTudoTimelineHist" class="ag-hist-tl-btn">Recolher tudo</button>',
                    '  <span id="lblStatsTimelineHist" class="ag-hist-tl-stats">0 itens</span>',
                    '</div>',
                    '<div id="wrapCardsTimelineHist" class="ag-hist-tl-scroll"></div>'
                ].join('')
            }
        });
        var idxWrap = (tab.items && typeof tab.items.indexOf === 'function') ? tab.items.indexOf(wrapperPanel) : -1;
        tab.insert(idxWrap >= 0 ? idxWrap : tab.items.getCount(), painelTimeline);
    }

    var state = painelTimeline._agTimelineState;
    if (!state) {
        state = {
            busca: '',
            itemKey: '',
            usuario: '',
            ordemRecentePrimeiro: true,
            collapsedMap: {},
            ultimoModelo: { itens: [], usuariosDisponiveis: [], totalItens: 0, totalPassos: 0, totalRegistros: 0 }
        };
        painelTimeline._agTimelineState = state;
    }

    function obterRegistrosCompletosStore() {
        var st = grid.getStore ? grid.getStore() : null;
        if (!st) return [];
        if (st.snapshot && st.snapshot.items) return st.snapshot.items;
        if (st.data && st.data.items) return st.data.items;
        if (typeof st.getRange === 'function') return st.getRange();
        return [];
    }

    function atualizarOpcoesSelects(modelo) {
        if (!painelTimeline.rendered || !painelTimeline.getEl()) return;
        var rootDom = painelTimeline.getEl().dom;
        var selItem = rootDom.querySelector('#selItemTimelineHist');
        var selUser = rootDom.querySelector('#selUsuarioTimelineHist');
        if (selItem) {
            var itemAtualExiste = !state.itemKey;
            var optsItem = ['<option value="">Todos os itens (' + modelo.totalItens + ')</option>'];
            modelo.itens.forEach(function(it) {
                if (it.itemKey === state.itemKey) itemAtualExiste = true;
                var label = 'Item ' + it.itemLabel + (it.codProduto ? ' - ' + it.codProduto : '') + (it.descricao ? ' - ' + it.descricao : '');
                if (label.length > 68) label = label.substring(0, 65) + '...';
                optsItem.push('<option value="' + htmlEncodeSeguro(it.itemKey) + '">' + htmlEncodeSeguro(label) + '</option>');
            });
            if (!itemAtualExiste) state.itemKey = '';
            selItem.innerHTML = optsItem.join('');
            selItem.value = state.itemKey;
        }
        if (selUser) {
            var userAtualExiste = !state.usuario;
            var optsUser = ['<option value="">Todos</option>'];
            modelo.usuariosDisponiveis.forEach(function(u) {
                if (u === state.usuario) userAtualExiste = true;
                optsUser.push('<option value="' + htmlEncodeSeguro(u) + '">' + htmlEncodeSeguro(u) + '</option>');
            });
            if (!userAtualExiste) state.usuario = '';
            selUser.innerHTML = optsUser.join('');
            selUser.value = state.usuario;
        }
    }

    function renderizarCardsApenas() {
        if (!painelTimeline.rendered || !painelTimeline.getEl()) return;
        var rootDom = painelTimeline.getEl().dom;
        var wrap = rootDom.querySelector('#wrapCardsTimelineHist');
        var lblStats = rootDom.querySelector('#lblStatsTimelineHist');
        if (!wrap) return;

        var res = gerarHtmlCardsTimelineHistorico(state.ultimoModelo, state, state.collapsedMap);
        wrap.innerHTML = res.html;
        if (lblStats) lblStats.textContent = res.statsText;
    }

    function atualizarDadosTimeline(repopularSelects) {
        var registros = obterRegistrosCompletosStore();
        state.ultimoModelo = construirLinhaDoTempoHistoricoDatas(registros, state.ordemRecentePrimeiro);
        if (repopularSelects !== false) {
            atualizarOpcoesSelects(state.ultimoModelo);
        }
        renderizarCardsApenas();
    }

    painelTimeline._agAtualizarTimeline = atualizarDadosTimeline;

    function vincularEventosDomTimeline() {
        if (!painelTimeline.rendered || !painelTimeline.getEl()) return;
        var rootDom = painelTimeline.getEl().dom;
        if (rootDom._agHistTimelineEventsBound) return;

        rootDom.addEventListener('input', function(e) {
            if (e.target && e.target.id === 'txtFiltroTimelineHist') {
                state.busca = e.target.value || '';
                renderizarCardsApenas();
            }
        });

        rootDom.addEventListener('change', function(e) {
            if (!e.target) return;
            if (e.target.id === 'selItemTimelineHist') {
                state.itemKey = e.target.value || '';
                renderizarCardsApenas();
            } else if (e.target.id === 'selUsuarioTimelineHist') {
                state.usuario = e.target.value || '';
                renderizarCardsApenas();
            }
        });

        rootDom.addEventListener('click', function(e) {
            var target = e.target;
            if (!target) return;

            if (target.id === 'btnOrdemTimelineHist') {
                state.ordemRecentePrimeiro = !state.ordemRecentePrimeiro;
                target.textContent = state.ordemRecentePrimeiro
                    ? 'Ordem: Mais recentes primeiro'
                    : 'Ordem: Cronologica (antiga primeiro)';
                atualizarDadosTimeline(false);
                return;
            }
            if (target.id === 'btnExpandirTudoTimelineHist') {
                state.collapsedMap = {};
                renderizarCardsApenas();
                return;
            }
            if (target.id === 'btnRecolherTudoTimelineHist') {
                (state.ultimoModelo.itens || []).forEach(function(it) {
                    state.collapsedMap[it.itemKey] = true;
                });
                renderizarCardsApenas();
                return;
            }

            var header = target.closest ? target.closest('.ag-hist-item-header') : null;
            if (header) {
                var card = header.closest('.ag-hist-item-card');
                var k = card ? card.getAttribute('data-item-key') : '';
                if (k) {
                    state.collapsedMap[k] = !state.collapsedMap[k];
                    renderizarCardsApenas();
                }
            }
        });

        rootDom._agHistTimelineEventsBound = true;
    }

    if (painelTimeline.rendered) {
        vincularEventosDomTimeline();
    } else if (!painelTimeline._agRenderHooked) {
        painelTimeline.on('afterrender', function() {
            vincularEventosDomTimeline();
            atualizarDadosTimeline(true);
        });
        painelTimeline._agRenderHooked = true;
    }

    function sincronizarDimensoesHistorico() {
        if (tab.isDestroyed || wrapperPanel.isDestroyed) return;
        try {
            var tabPanel = tab.up ? tab.up('tabpanel') : null;
            var editView = tab.up ? (tab.up('EditViewDeHistoricoDeManutencaoDeDatas') || (tabPanel && tabPanel.up ? tabPanel.up() : null)) : null;
            var fieldset = tab.down ? tab.down('[itemid="alteracoesNoDocumentoSelecionado"]') : null;
            var fsH = (fieldset && fieldset.getHeight && fieldset.getHeight() > 0) ? fieldset.getHeight() : 62;

            var fieldsetDom = (fieldset && fieldset.getEl && fieldset.getEl()) ? fieldset.getEl().dom : null;
            var fieldsetRect = fieldsetDom ? fieldsetDom.getBoundingClientRect() : null;
            var viewportH = window.innerHeight || (document.documentElement ? document.documentElement.clientHeight : 0) || 0;
            var viewportW = window.innerWidth || (document.documentElement ? document.documentElement.clientWidth : 0) || 0;

            var containerBottom = 0;
            var ancDom = (editView && editView.getEl && editView.getEl()) ? editView.getEl().dom : ((tab.getEl && tab.getEl()) ? tab.getEl().dom : null);
            for (var lvl = 0; lvl < 6 && ancDom; lvl++) {
                var rAnc = ancDom.getBoundingClientRect ? ancDom.getBoundingClientRect() : null;
                if (rAnc && rAnc.height > 200 && rAnc.bottom > 200 && rAnc.bottom <= (viewportH - 20)) {
                    containerBottom = containerBottom > 0 ? Math.min(containerBottom, rAnc.bottom) : rAnc.bottom;
                }
                ancDom = ancDom.parentElement;
            }

            var dims = calcularDimensoesDisponiveisHistorico({
                fieldsetRect: fieldsetRect,
                containerBottom: containerBottom,
                tabW: tab.getWidth ? tab.getWidth() : 0,
                editW: (editView && editView.getWidth) ? editView.getWidth() : 0,
                editH: (editView && editView.getHeight) ? editView.getHeight() : 0,
                fsH: fsH,
                viewportH: viewportH,
                viewportW: viewportW
            });

            var w = dims.width;
            var h = dims.height;

            if (w > 100 && h > 150) {
                if (painelTimeline.isVisible && painelTimeline.isVisible()) {
                    var curTlW = painelTimeline.getWidth ? painelTimeline.getWidth() : 0;
                    var curTlH = painelTimeline.getHeight ? painelTimeline.getHeight() : 0;
                    if ((Math.abs(curTlW - w) > 2 || Math.abs(curTlH - h) > 2) && painelTimeline.setSize) {
                        painelTimeline.setSize(w, h);
                    }
                }
                if (wrapperPanel.isVisible && wrapperPanel.isVisible()) {
                    var curGrW = grid.getWidth ? grid.getWidth() : 0;
                    var curGrH = grid.getHeight ? grid.getHeight() : 0;
                    if (Math.abs(curGrW - w) > 2 || Math.abs(curGrH - h) > 2) {
                        if (wrapperPanel.setSize) wrapperPanel.setSize(w, h);
                        if (grid.setSize) grid.setSize(w, h);
                    }
                }
            }
        } catch (e) {}
    }

    painelTimeline._agSincronizarDimensoes = sincronizarDimensoesHistorico;

    if (!tab._agHistResizeHooked) {
        tab.on('resize', function() {
            setTimeout(sincronizarDimensoesHistorico, 15);
        });
        tab.on('activate', function() {
            setTimeout(sincronizarDimensoesHistorico, 30);
        });
        tab._agHistResizeHooked = true;
    }

    var tabPanelPai = tab.up ? tab.up('tabpanel') : null;
    var editViewPai = tab.up ? (tab.up('EditViewDeHistoricoDeManutencaoDeDatas') || (tabPanelPai && tabPanelPai.up ? tabPanelPai.up() : null)) : null;
    if (editViewPai && !editViewPai._agHistEditResizeHooked) {
        editViewPai.on('resize', function() {
            setTimeout(sincronizarDimensoesHistorico, 30);
        });
        editViewPai._agHistEditResizeHooked = true;
    }

    if (!painelTimeline._agRespObserversBound) {
        var debounceResizeTimer = null;
        var dispararResizeDebounced = function() {
            if (debounceResizeTimer) clearTimeout(debounceResizeTimer);
            debounceResizeTimer = setTimeout(sincronizarDimensoesHistorico, 50);
        };

        window.addEventListener('resize', dispararResizeDebounced);

        var roInstance = null;
        if (typeof window.ResizeObserver === 'function') {
            try {
                roInstance = new window.ResizeObserver(dispararResizeDebounced);
                var fsObs = tab.down ? tab.down('[itemid="alteracoesNoDocumentoSelecionado"]') : null;
                if (fsObs && fsObs.getEl && fsObs.getEl() && fsObs.getEl().dom) {
                    roInstance.observe(fsObs.getEl().dom);
                }
                if (editViewPai && editViewPai.getEl && editViewPai.getEl() && editViewPai.getEl().dom) {
                    roInstance.observe(editViewPai.getEl().dom);
                }
            } catch (e) {}
        }

        painelTimeline.on('destroy', function() {
            if (debounceResizeTimer) clearTimeout(debounceResizeTimer);
            window.removeEventListener('resize', dispararResizeDebounced);
            if (roInstance && typeof roInstance.disconnect === 'function') {
                roInstance.disconnect();
            }
        });
        painelTimeline._agRespObserversBound = true;
    }

    // 2. Botoes de alternancia entre Linha do Tempo e Tabela Completa no cabecalho
    var btnTimeline = headerBox.down ? headerBox.down('#btnModoLinhaDoTempoHistorico') : null;
    var btnTabela = headerBox.down ? headerBox.down('#btnModoTabelaHistorico') : null;

    function aplicarModoHistorico(modo) {
        var modoEfetivo = modo === 'tabela' ? 'tabela' : 'timeline';
        salvarModoVisualizacaoHistoricoDatas(modoEfetivo);

        var bTl = headerBox.down ? headerBox.down('#btnModoLinhaDoTempoHistorico') : btnTimeline;
        var bTb = headerBox.down ? headerBox.down('#btnModoTabelaHistorico') : btnTabela;

        if (bTl && bTb) {
            if (modoEfetivo === 'timeline') {
                bTl.addCls('ag-hist-mode-btn-active');
                bTb.removeCls('ag-hist-mode-btn-active');
            } else {
                bTb.addCls('ag-hist-mode-btn-active');
                bTl.removeCls('ag-hist-mode-btn-active');
            }
        }

        if (modoEfetivo === 'timeline') {
            wrapperPanel.hide();
            painelTimeline.show();
            vincularEventosDomTimeline();
            atualizarDadosTimeline(true);
        } else {
            painelTimeline.hide();
            wrapperPanel.show();
            if (wrapperPanel.updateLayout) wrapperPanel.updateLayout();
            if (grid.doLayout) grid.doLayout();
            var view = grid.getView ? grid.getView() : null;
            if (view && view.refresh) view.refresh();
        }
        sincronizarDimensoesHistorico();
        setTimeout(sincronizarDimensoesHistorico, 60);
    }

    if (!btnTimeline) {
        btnTimeline = Ext.create('Ext.button.Button', {
            itemId: 'btnModoLinhaDoTempoHistorico',
            text: 'Linha do Tempo',
            tooltip: 'Visualizacao agrupada por item em linha do tempo cronologica',
            cls: 'ag-btn-extjs',
            margin: '0 6 0 12',
            handler: function() {
                aplicarModoHistorico('timeline');
            }
        });
        btnTabela = Ext.create('Ext.button.Button', {
            itemId: 'btnModoTabelaHistorico',
            text: 'Tabela Completa',
            tooltip: 'Grade detalhada com ordenacao local em todas as colunas e filtro rapido',
            cls: 'ag-btn-extjs',
            margin: '0 4 0 0',
            handler: function() {
                aplicarModoHistorico('tabela');
            }
        });
        headerBox.add([btnTimeline, btnTabela]);
        if (headerBox.updateLayout) headerBox.updateLayout();
    }

    var store = grid.getStore ? grid.getStore() : null;
    if (store && !store._agHistTimelineStoreHooked) {
        store.on('load', function() {
            var tbFiltro = grid.down ? grid.down('#tbFiltroHistoricoLocal') : null;
            var txtFiltro = tbFiltro && tbFiltro.down ? tbFiltro.down('#txtFiltroHistoricoTabela') : null;
            if (txtFiltro && txtFiltro.getValue && txtFiltro.getValue().trim() !== '') {
                aplicarFiltroLocalTabelaHistorico(grid, txtFiltro.getValue());
            } else {
                atualizarContadorTabelaHistorico(grid);
            }
            if (painelTimeline && !painelTimeline.isDestroyed && typeof painelTimeline._agAtualizarTimeline === 'function') {
                painelTimeline._agAtualizarTimeline(true);
            }
            sincronizarDimensoesHistorico();
            setTimeout(sincronizarDimensoesHistorico, 60);
        });
        store._agHistTimelineStoreHooked = true;
    }

    if (!grid._agHistDblClickHooked) {
        grid.on('itemdblclick', function(view, record) {
            if (!record) return;
            var infoNum = obterNumeroItemOrdenacaoHistorico(record);
            var codInfo = extrairCodigoProdutoManutencao(record);
            var codExib = codInfo.cod + (codInfo.ref ? '.' + codInfo.ref : '');
            var desc = extrairDescricaoProdutoManutencao(record) || String(obterCampoRegistroManutencao(record, 'Produto') || '').trim();
            state.itemKey = infoNum.num + '|' + infoNum.sub + '|' + codExib + '|' + desc;
            aplicarModoHistorico('timeline');
        });
        grid._agHistDblClickHooked = true;
    }

    if (!painelTimeline._agModoInicialAplicado) {
        painelTimeline._agModoInicialAplicado = true;
        aplicarModoHistorico(obterModoVisualizacaoHistoricoDatas());
    } else if (typeof painelTimeline._agSincronizarDimensoes === 'function') {
        painelTimeline._agSincronizarDimensoes();
    }
}

function configurarGridHistoricoManutencaoDatas(grid) {
    if (!grid || grid.isDestroyed || !isGridHistoricoManutencaoDatas(grid)) return;
    try {
        if (!grid._agHistColunasReconfiguradas && grid.headerCt && typeof grid.headerCt.getGridColumns === 'function') {
            var colsAtuais = grid.headerCt.getGridColumns() || [];
            var jaTemCod = colsAtuais.some(function(c) {
                return c && (c.dataIndex === '__CodProdutoHist' || c.header === 'Cód. Produto');
            });
            if (!jaTemCod && colsAtuais.length > 0 && typeof grid.reconfigure === 'function') {
                var cfgs = colsAtuais.map(function(c) {
                    return {
                        header: c.text || c.header || '',
                        text: c.text || c.header || '',
                        dataIndex: c.dataIndex,
                        width: c.width,
                        hidden: !!c.hidden,
                        renderer: c.renderer,
                        sortable: true
                    };
                });
                grid._agHistColunasReconfiguradas = true;
                grid.reconfigure(grid.getStore(), transformarDefinicaoColunasHistoricoDatas(cfgs));
            } else {
                grid._agHistColunasReconfiguradas = true;
            }
        }

        configurarOrdenacaoGridHistoricoDatas(grid);

        var tbFiltro = grid.down ? grid.down('#tbFiltroHistoricoLocal') : null;
        if (!tbFiltro && typeof grid.addDocked === 'function') {
            tbFiltro = Ext.create('Ext.toolbar.Toolbar', {
                itemId: 'tbFiltroHistoricoLocal',
                dock: 'top',
                items: [
                    {
                        xtype: 'textfield',
                        itemId: 'txtFiltroHistoricoTabela',
                        fieldLabel: 'Filtrar registros',
                        labelWidth: 92,
                        width: 340,
                        emptyText: 'Item, cod. produto, descricao, data, motivo, usuario...',
                        listeners: {
                            change: {
                                buffer: 180,
                                fn: function(field, novoValor) {
                                    var g = field.up('grid') || obterGridHistoricoManutencaoDatas();
                                    if (g) aplicarFiltroLocalTabelaHistorico(g, novoValor);
                                }
                            }
                        }
                    },
                    {
                        xtype: 'button',
                        itemId: 'btnLimparFiltroHistoricoTabela',
                        text: 'Limpar filtro',
                        cls: 'ag-btn-extjs',
                        handler: function(btn) {
                            var tb = btn.up('toolbar');
                            var tf = tb ? tb.down('#txtFiltroHistoricoTabela') : null;
                            if (tf) tf.setValue('');
                            var g = btn.up('grid') || obterGridHistoricoManutencaoDatas();
                            if (g) aplicarFiltroLocalTabelaHistorico(g, '');
                        }
                    },
                    '->',
                    {
                        xtype: 'tbtext',
                        itemId: 'lblQtdRegistrosHistoricoTabela',
                        text: '0 registros',
                        style: 'font-weight: bold; color: #15428b; margin-right: 6px;'
                    },
                    {
                        xtype: 'tbtext',
                        text: 'Dica: duplo clique na linha abre o item na Linha do Tempo',
                        style: 'color: #4b5563; font-size: 10px;'
                    }
                ]
            });
            grid.addDocked(tbFiltro);
            atualizarContadorTabelaHistorico(grid);
        }

        configurarPainelLinhaDoTempoHistorico(grid);
    } catch (e) {
        console.warn('[ERP Optimizer] Erro ao configurar Historico de Manutencao de Datas:', e);
    }
}

// --------------------------------------------------------------------------
// 7. Sincronização do Limite de 500 Registros e Injeção de Botões
// --------------------------------------------------------------------------

// --------------------------------------------------------------------------
// Motor de Ordenacao Local e Inteligente do Painel de Controle de Producao
// --------------------------------------------------------------------------

function normalizarValorParaComparacaoProducao(val, property) {
    if (val === null || val === undefined || val === '') {
        return null;
    }

    // Campos de Data (DataDeMovimentacao, DataDeAutorizacao, DataDePrevisaoInicio, DataDePrevisaoFim, etc.)
    if (property === 'DataDeMovimentacao' || property === 'DataDeAutorizacao' || 
        property === 'DataDePrevisaoInicio' || property === 'DataDePrevisaoFim' ||
        property === 'DataDeEmissao' || property === 'DataDeProducao' || property === 'DataCancelamento') {
        
        if (val instanceof Date) {
            var t = val.getTime();
            return isNaN(t) ? null : t;
        }
        if (typeof val === 'number') {
            return isNaN(val) ? null : val;
        }
        if (typeof val === 'string') {
            var str = val.trim();
            if (!str) return null;
            // Formato /Date(1234567890)/
            var matchMs = /\/Date\((-?\d+)/.exec(str);
            if (matchMs) {
                return parseInt(matchMs[1], 10);
            }
            // Formato brasileiro DD/MM/YYYY ou DD/MM/YYYY HH:mm:ss
            var matchBr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(str);
            if (matchBr) {
                var dia = parseInt(matchBr[1], 10);
                var mes = parseInt(matchBr[2], 10) - 1;
                var ano = parseInt(matchBr[3], 10);
                var hora = matchBr[4] ? parseInt(matchBr[4], 10) : 0;
                var min = matchBr[5] ? parseInt(matchBr[5], 10) : 0;
                var seg = matchBr[6] ? parseInt(matchBr[6], 10) : 0;
                var d = new Date(ano, mes, dia, hora, min, seg);
                return isNaN(d.getTime()) ? null : d.getTime();
            }
            // ISO ou parse padrao
            var parsed = Date.parse(str);
            return isNaN(parsed) ? null : parsed;
        }
        return null;
    }

    // Campos Numericos (QuantidadeASerProduzida, TotalEmPercentualApontado, etc.)
    if (property === 'QuantidadeASerProduzida' || property === 'QuantidadeProduzida' ||
        property === 'TotalEmPercentualApontado' || property === 'PercentualDeProgresso' ||
        property === 'NumeroDoDocumento' || property === 'NumeroDoDocumentoAuxiliar' ||
        property === 'Estagio') {

        if (typeof val === 'number') {
            return isNaN(val) ? null : val;
        }
        if (typeof val === 'string') {
            var s = val.trim();
            if (!s) return null;
            if (s.indexOf(',') !== -1) {
                s = s.replace(/\./g, '').replace(',', '.');
            }
            var num = parseFloat(s);
            return isNaN(num) ? null : num;
        }
        return null;
    }

    // Demais campos: String normalizada
    return String(val).trim();
}

function extrairValorDoItemProducao(item, property) {
    if (!item) return null;
    if (typeof item.get === 'function') {
        var v = item.get(property);
        if (v !== undefined) return v;
    }
    if (item.data && item.data[property] !== undefined) {
        return item.data[property];
    }
    return item[property];
}

function compararValoresGridProducao(itemA, itemB, property, direction) {
    var rawA = extrairValorDoItemProducao(itemA, property);
    var rawB = extrairValorDoItemProducao(itemB, property);

    var vA = normalizarValorParaComparacaoProducao(rawA, property);
    var vB = normalizarValorParaComparacaoProducao(rawB, property);

    var dir = (direction || 'ASC').toUpperCase();
    var mult = dir === 'DESC' ? -1 : 1;

    // Nulos sempre no final da lista, tanto em ASC quanto em DESC
    if (vA === null && vB === null) return 0;
    if (vA === null) return 1;
    if (vB === null) return -1;

    if (typeof vA === 'number' && typeof vB === 'number') {
        if (vA === vB) return 0;
        return (vA < vB ? -1 : 1) * mult;
    }

    // Strings: comparacao natural em portugues com suporte numerico (ex: ORP 50/1 < 50/2 < 50/10)
    var strA = String(vA);
    var strB = String(vB);
    var cmp = strA.localeCompare(strB, 'pt-BR', { numeric: true, sensitivity: 'base' });
    return cmp * mult;
}

function configurarOrdenacaoGridProducao(grid) {
    if (!grid || !isGridDeProducao(grid)) return;
    try {
        grid.sortableColumns = true;
        if (grid.headerCt) {
            grid.headerCt.sortable = true;
        }

        // 1. Configura todas as colunas visiveis do grid de producao
        var colecoesDeColunas = [];
        if (grid.headerCt && typeof grid.headerCt.getGridColumns === 'function') {
            try { colecoesDeColunas.push(grid.headerCt.getGridColumns()); } catch(e) {}
        }
        if (grid.headerCt && grid.headerCt.items && grid.headerCt.items.items) {
            colecoesDeColunas.push(grid.headerCt.items.items);
        }
        if (Array.isArray(grid.columns)) {
            colecoesDeColunas.push(grid.columns);
        }

        for (var c = 0; c < colecoesDeColunas.length; c++) {
            var cols = colecoesDeColunas[c];
            if (!cols || !cols.length) continue;
            for (var i = 0; i < cols.length; i++) {
                var col = cols[i];
                if (!col) continue;

                // Colunas de acao ou botoes nao sao ordenaveis
                if (col.xtype === 'actioncolumn' || isColunaDoBotaoFinalizar(col, grid)) {
                    col.sortable = false;
                    continue;
                }

                // Todas as colunas com dataIndex passam a ser sortaveis
                if (col.dataIndex && String(col.dataIndex).trim() !== '') {
                    col.sortable = true;
                    col.possibleSortStates = ['ASC', 'DESC'];
                }
            }
        }

        // 2. Configura a store para ordenacao local instantanea
        var store = grid.getStore ? grid.getStore() : null;
        if (store) {
            store.remoteSort = false;

            // Injeta comparador inteligente customizado no store
            store.createComparator = function(sorters) {
                if (!sorters || !sorters.length) return function() { return 0; };
                return function(r1, r2) {
                    for (var sIdx = 0; sIdx < sorters.length; sIdx++) {
                        var s = sorters[sIdx];
                        var prop = s.property;
                        var dir = (s.direction || 'ASC').toUpperCase();
                        var res = compararValoresGridProducao(r1, r2, prop, dir);
                        if (res !== 0) return res;
                    }
                    return 0;
                };
            };

            // Hook no store.sort para sincronizar perfeitamente com Modo Liberacao (Cache Integral)
            if (!store._agSortHooked) {
                var origSort = store.sort;
                store.sort = function(sorters, direction, where, doSort) {
                    var prop = null, dir = 'ASC';
                    if (typeof sorters === 'string') {
                        prop = sorters;
                        dir = direction || 'ASC';
                    } else if (Array.isArray(sorters) && sorters.length) {
                        prop = sorters[0].property;
                        dir = sorters[0].direction || 'ASC';
                    } else if (sorters && typeof sorters === 'object') {
                        prop = sorters.property;
                        dir = sorters.direction || 'ASC';
                    }

                    // Se estiver em Modo Liberacao e possuir cache integral carregado
                    if (prop && window.__ERP_CACHE_LIBERACAO && Array.isArray(window.__ERP_CACHE_LIBERACAO.registros) && window.__ERP_CACHE_LIBERACAO.registros.length > 0) {
                        window.__ERP_CACHE_LIBERACAO.registros.sort(function(a, b) {
                            return compararValoresGridProducao(a, b, prop, dir);
                        });

                        // Atualiza sorters no store para manter o estado sincronizado
                        if (this.sorters && this.sorters.clear && this.decodeSorters) {
                            try {
                                this.sorters.clear();
                                this.sorters.addAll(this.decodeSorters([{ property: prop, direction: dir }]));
                            } catch(e) {}
                        }

                        var primeiros500 = window.__ERP_CACHE_LIBERACAO.registros.slice(0, 500);
                        if (this.loadData) {
                            this.loadData(primeiros500);
                        }
                        this.totalCount = window.__ERP_CACHE_LIBERACAO.registros.length;

                        // Atualiza paging toolbar se presente
                        var pt = grid.down ? grid.down('pagingtoolbar') : null;
                        if (pt && typeof pt.onLoad === 'function') {
                            try { pt.onLoad(); } catch(e) {}
                        }
                        return;
                    }

                    // Modo padrao: ordenacao local em memoria via comparator ExtJS
                    this.remoteSort = false;
                    return origSort.apply(this, arguments);
                };
                store._agSortHooked = true;
            }
        }
    } catch(e) {
        console.warn('[ERP Optimizer] Erro ao configurar ordenacao do grid de producao:', e);
    }
}

function sincronizarGridPara500(grid) {
    if (!grid || !isGridDeProducao(grid)) return;
    try {
        var store = grid.getStore ? grid.getStore() : null;
        if (store) {
            store.pageSize = 500;
            store.remoteSort = false;
            if (store.proxy) {
                store.proxy.extraParams = store.proxy.extraParams || {};
                store.proxy.extraParams.limit = 500;
            }
        }
        var pt = grid.down ? grid.down('pagingtoolbar') : null;
        if (pt) {
            pt.pageSize = 500;
            if (pt.store) {
                pt.store.pageSize = 500;
                pt.store.remoteSort = false;
            }
        }
        configurarOrdenacaoGridProducao(grid);
    } catch(e) {}
}

// --------------------------------------------------------------------------
// 6. Estilos Customizados e Injeção de Botões Padrão ExtJS 4 / ERP
// --------------------------------------------------------------------------

function injetarEstilosPersonalizados() {
    if (document.getElementById('erp-ext-custom-css')) return;
    var style = document.createElement('style');
    style.id = 'erp-ext-custom-css';
    style.textContent = `
        /* Botões padrão ExtJS 4 da Extensão para Toolbars e Janelas */
        .ag-btn-extjs {
            background: #f0f4f9 linear-gradient(to bottom, #ffffff 0%, #e2ecf7 100%) !important;
            border: 1px solid #a3bde3 !important;
            border-radius: 3px !important;
            box-shadow: inset 0 1px 0 #ffffff, 0 1px 1px rgba(0,0,0,0.06) !important;
            cursor: pointer !important;
            padding: 2px 10px !important;
        }
        .ag-btn-destaque-csv {
            background: #f0fdf4 linear-gradient(to bottom, #ffffff 0%, #dcfce7 100%) !important;
            border-color: #86efac !important;
        }
        .ag-btn-destaque-csv .x-btn-inner {
            color: #166534 !important;
            font-weight: bold !important;
        }
        .ag-textarea-csv textarea {
            font-family: Consolas, monospace, sans-serif !important;
            font-size: 11px !important;
            line-height: 1.4 !important;
        }
        .ag-btn-extjs .x-btn-inner {
            color: #15428b !important;
            font-family: tahoma, arial, verdana, sans-serif !important;
            font-size: 11px !important;
            font-weight: bold !important;
            line-height: 16px !important;
        }
        .ag-btn-extjs:hover, .ag-btn-extjs.x-btn-over {
            background: linear-gradient(to bottom, #eaf2fd 0%, #d3e5fa 100%) !important;
            border-color: #7da2ce !important;
            box-shadow: inset 0 1px 0 #ffffff, 0 1px 2px rgba(0,0,0,0.1) !important;
        }
        .ag-btn-extjs:hover .x-btn-inner, .ag-btn-extjs.x-btn-over .x-btn-inner {
            color: #0c2c62 !important;
        }
        .ag-btn-extjs:active, .ag-btn-extjs.x-btn-pressed {
            background: linear-gradient(to bottom, #d0e3f8 0%, #e6effa 100%) !important;
            border-color: #6d93c0 !important;
            box-shadow: inset 0 1px 2px rgba(0,0,0,0.15) !important;
        }

        /* Botão / Badge de OPs Bloqueadas por MRP na Toolbar */
        .ag-btn-mrp {
            background: #fff5f5 linear-gradient(to bottom, #ffffff 0%, #fee2e2 100%) !important;
            border: 1px solid #f87171 !important;
            border-radius: 3px !important;
            box-shadow: inset 0 1px 0 #ffffff, 0 1px 1px rgba(220, 38, 38, 0.1) !important;
            cursor: pointer !important;
            padding: 2px 8px !important;
            margin: 0 16px 0 8px !important;
            vertical-align: middle !important;
        }
        .ag-btn-mrp .x-btn-inner {
            color: #b91c1c !important;
            font-family: tahoma, arial, verdana, sans-serif !important;
            font-size: 11px !important;
            font-weight: bold !important;
            line-height: 16px !important;
        }
        .ag-btn-mrp:hover, .ag-btn-mrp.x-btn-over {
            background: linear-gradient(to bottom, #fee2e2 0%, #fecaca 100%) !important;
            border-color: #ef4444 !important;
            box-shadow: inset 0 1px 0 #ffffff, 0 1px 2px rgba(220, 38, 38, 0.2) !important;
        }
        .ag-btn-mrp:hover .x-btn-inner, .ag-btn-mrp.x-btn-over .x-btn-inner {
            color: #991b1b !important;
        }

        /* Indicadores visuais reforcados de ordenacao nas colunas do grid */
        .x-column-header-sort-ASC, .x-column-header-sort-DESC {
            background-color: #dceaf8 !important;
        }
        .x-column-header-sort-ASC .x-column-header-text,
        .x-column-header-sort-DESC .x-column-header-text {
            font-weight: bold !important;
            color: #0b497b !important;
        }

        /* Botão inline dentro da coluna de Ação da tabela */
        .ag-btn-finalizar-inline {
            display: inline-block;
            background: #f0f4f9 linear-gradient(to bottom, #ffffff 0%, #e2ecf7 100%);
            border: 1px solid #a3bde3;
            border-radius: 3px;
            color: #15428b;
            font-family: tahoma, arial, verdana, sans-serif;
            font-size: 10px;
            font-weight: bold;
            padding: 1px 6px;
            cursor: pointer;
            box-shadow: inset 0 1px 0 #ffffff, 0 1px 1px rgba(0, 0, 0, 0.08);
            line-height: 14px;
            text-align: center;
            vertical-align: middle;
            text-decoration: none;
            user-select: none;
            box-sizing: border-box;
            max-width: 100%;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            transition: border-color 0.15s, background-color 0.15s;
        }
        .ag-btn-finalizar-inline:hover {
            background: linear-gradient(to bottom, #eaf2fd 0%, #d3e5fa 100%);
            border-color: #7da2ce;
            color: #0c2c62;
            box-shadow: inset 0 1px 0 #ffffff, 0 1px 2px rgba(0, 0, 0, 0.12);
        }
        .ag-btn-finalizar-inline:active {
            background: linear-gradient(to bottom, #d0e3f8 0%, #e6effa 100%);
            border-color: #6d93c0;
            box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.2);
        }

        /* Barra de Progresso Ultra-Otimizada para Apontamento */
        .ag-prog-bar-container {
            max-width: 85px;
            width: 100%;
            min-width: 35px;
            height: 14px;
            position: relative;
            background: #e0e6ed;
            border: 1px solid #a3bde3;
            border-radius: 2px;
            overflow: hidden;
            margin: 0 auto;
            display: block;
            box-sizing: border-box;
        }
        .ag-prog-bar-fill {
            height: 100%;
            background: linear-gradient(to bottom, #a3c2e8 0%, #689bd2 100%);
            transition: width 0.15s ease-out;
        }
        .ag-prog-bar-text {
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            text-align: center;
            font-size: 9px;
            line-height: 12px;
            font-family: tahoma, arial, verdana, sans-serif;
            font-weight: bold;
            color: #15428b;
            text-shadow: 0 1px 0 rgba(255, 255, 255, 0.85);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            pointer-events: none;
        }

        /* Checkbox do Modo Liberação de OP no estilo nativo do ERP */
        .ag-checkbox-extjs {
            margin-left: 12px !important;
            margin-right: 8px !important;
            vertical-align: middle !important;
        }
        .ag-checkbox-extjs td.x-form-item-body {
            vertical-align: middle !important;
        }
        .ag-checkbox-extjs .x-form-cb-label {
            font-family: tahoma, arial, verdana, sans-serif !important;
            font-size: 11px !important;
            font-weight: bold !important;
            color: #15428b !important;
            cursor: pointer !important;
            user-select: none !important;
            line-height: 16px !important;
            padding-left: 5px !important;
        }
        .ag-checkbox-extjs:hover .x-form-cb-label {
            color: #0c2c62 !important;
        }
        .ag-checkbox-extjs .x-form-checkbox {
            cursor: pointer !important;
            vertical-align: middle !important;
        }

        /* Botão de Meses Anteriores no Grid de Confirmação */
        .ag-btn-meses-ant {
            margin-left: 8px !important;
            vertical-align: middle !important;
        }
        .ag-btn-meses-ant .x-btn-inner {
            font-family: tahoma, arial, verdana, sans-serif !important;
            font-size: 11px !important;
            font-weight: bold !important;
            color: #15428b !important;
        }
        .ag-btn-meses-ant-destaque {
            border-color: #d97706 !important;
            background-color: #fef3c7 !important;
        }
        .ag-btn-meses-ant-destaque .x-btn-inner {
            color: #b45309 !important;
        }

        /* Botão de Alternar TMV (I507 / I516) ao lado do campo */
        .ag-btn-toggle-tmv {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            height: 22px !important;
            padding: 0 10px !important;
            margin-left: 8px !important;
            background: linear-gradient(180deg, #f9fafb 0%, #e5e9f0 100%) !important;
            border: 1px solid #a3b8cc !important;
            border-radius: 3px !important;
            color: #15428b !important;
            font-family: tahoma, arial, verdana, sans-serif !important;
            font-size: 11px !important;
            font-weight: bold !important;
            cursor: pointer !important;
            white-space: nowrap !important;
            user-select: none !important;
            box-shadow: 0 1px 2px rgba(0,0,0,0.06) !important;
            line-height: 20px !important;
            vertical-align: middle !important;
            flex-shrink: 0 !important;
            outline: none !important;
            transition: background 0.15s, border-color 0.15s, color 0.15s !important;
        }
        .ag-btn-toggle-tmv:hover {
            background: linear-gradient(180deg, #ffffff 0%, #d8e4f1 100%) !important;
            border-color: #15428b !important;
            color: #0b2c64 !important;
            box-shadow: 0 1px 3px rgba(21,66,139,0.18) !important;
        }
        .ag-btn-toggle-tmv:active {
            background: #d0deec !important;
            box-shadow: inset 0 1px 2px rgba(0,0,0,0.15) !important;
        }

        /* Barra de progresso da Manutencao de Datas em Lote */
        .ag-progressbar-lote .x-progress-bar {
            background-color: #15428b !important;
            background-image: linear-gradient(to bottom, #2563eb 0%, #15428b 100%) !important;
            border-color: #1d4ed8 !important;
        }
        .ag-progressbar-lote .x-progress-text {
            font-weight: bold !important;
            font-size: 11px !important;
            color: #ffffff !important;
        }

        /* Supressão total do botão flutuante */
        #erp_btn_flutuante_finalizar {
            display: none !important;
            visibility: hidden !important;
            opacity: 0 !important;
            pointer-events: none !important;
        }

        /* Animação do spinner do badge de progresso */
        @keyframes erp-spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
        }

        /* Estilo perfeitamente alinhado com o design do ERP na Toolbar */
        .ag-progresso-toolbar {
            margin-left: 12px !important;
            vertical-align: middle !important;
            display: inline-block !important;
        }
        .ag-progresso-ativo {
            display: inline-flex;
            align-items: center;
            background: #eaf2fd linear-gradient(to bottom, #ffffff 0%, #e2ecf7 100%);
            border: 1px solid #a3bde3;
            border-radius: 3px;
            padding: 2px 10px;
            font-family: tahoma, arial, verdana, sans-serif;
            font-size: 11px;
            color: #15428b;
            box-shadow: inset 0 1px 0 #ffffff, 0 1px 1px rgba(0, 0, 0, 0.06);
            line-height: 16px;
            white-space: nowrap;
        }
        .ag-progresso-concluido {
            display: inline-flex;
            align-items: center;
            background: #edf7ed linear-gradient(to bottom, #ffffff 0%, #e8f5e9 100%);
            border: 1px solid #b7dfb9;
            border-radius: 3px;
            padding: 2px 10px;
            font-family: tahoma, arial, verdana, sans-serif;
            font-size: 11px;
            font-weight: bold;
            color: #2e7d32;
            box-shadow: inset 0 1px 0 #ffffff, 0 1px 1px rgba(0, 0, 0, 0.06);
            line-height: 16px;
            white-space: nowrap;
        }
        .ag-tb-spinner {
            display: inline-block;
            width: 10px;
            height: 10px;
            border: 2px solid #a3bde3;
            border-top-color: #15428b;
            border-radius: 50%;
            animation: erp-spin 0.75s linear infinite;
            margin-right: 6px;
            vertical-align: middle;
        }

        /* ============================================================== */
        /* Timeline Visual e Tabela do Historico de Alteracoes de Datas   */
        /* ============================================================== */
        .ag-hist-mode-btn-active {
            background: linear-gradient(to bottom, #1e56a0 0%, #15428b 100%) !important;
            border-color: #0e2f66 !important;
            box-shadow: inset 0 1px 0 rgba(255,255,255,0.2) !important;
        }
        .ag-hist-mode-btn-active .x-btn-inner {
            color: #ffffff !important;
        }
        .ag-hist-mode-btn-active:hover {
            background: linear-gradient(to bottom, #2463b8 0%, #184b9c 100%) !important;
        }
        .ag-hist-timeline-root {
            font-family: tahoma, arial, verdana, sans-serif;
            font-size: 11px;
            color: #1f2937;
            background: #f3f6fb;
            width: 100%;
            height: 100%;
            display: flex;
            flex-direction: column;
            box-sizing: border-box;
            overflow: hidden;
            border: 1px solid #b5c9e2;
            border-radius: 3px;
        }
        .ag-hist-tl-toolbar {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 6px;
            padding: 6px 10px;
            background: linear-gradient(to bottom, #ffffff 0%, #e9f0fa 100%);
            border-bottom: 1px solid #b5c9e2;
            flex-shrink: 0;
        }
        .ag-hist-tl-filter-group {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            min-width: 0;
        }
        .ag-hist-tl-filter-group label {
            font-weight: bold;
            color: #15428b;
            font-size: 11px;
            white-space: nowrap;
        }
        .ag-hist-tl-input,
        .ag-hist-tl-select {
            height: 24px;
            padding: 2px 7px;
            border: 1px solid #9bb6d6;
            border-radius: 3px;
            background: #ffffff;
            color: #1f2937;
            font-family: tahoma, arial, verdana, sans-serif;
            font-size: 11px;
            outline: none;
            box-sizing: border-box;
        }
        .ag-hist-tl-input {
            width: 175px;
            min-width: 120px;
            max-width: 240px;
            flex: 1 1 140px;
        }
        .ag-hist-tl-select {
            max-width: 230px;
            min-width: 90px;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        #selItemTimelineHist {
            width: 215px;
            max-width: 240px;
        }
        #selUsuarioTimelineHist {
            width: 115px;
            max-width: 145px;
        }
        .ag-hist-tl-input:focus,
        .ag-hist-tl-select:focus {
            border-color: #15428b;
            box-shadow: 0 0 0 2px rgba(21, 66, 139, 0.12);
        }
        .ag-hist-tl-btn {
            height: 24px;
            padding: 0 8px;
            border: 1px solid #a3bde3;
            border-radius: 3px;
            background: linear-gradient(to bottom, #ffffff 0%, #e2ecf7 100%);
            color: #15428b;
            font-family: tahoma, arial, verdana, sans-serif;
            font-size: 11px;
            font-weight: bold;
            cursor: pointer;
            white-space: nowrap;
        }
        .ag-hist-tl-btn:hover {
            background: linear-gradient(to bottom, #eaf2fd 0%, #d3e5fa 100%);
            border-color: #7da2ce;
        }
        .ag-hist-tl-stats {
            margin-left: auto;
            font-size: 11px;
            color: #334e68;
            font-weight: bold;
            background: #ffffff;
            border: 1px solid #c5d6ec;
            border-radius: 10px;
            padding: 2px 10px;
            white-space: nowrap;
        }
        .ag-hist-tl-scroll {
            flex: 1 1 auto;
            min-height: 0;
            overflow-y: auto;
            padding: 10px 12px 18px 12px;
        }
        .ag-hist-tl-empty {
            background: #ffffff;
            border: 1px dashed #b5c9e2;
            border-radius: 4px;
            padding: 28px 16px;
            text-align: center;
            color: #4b5563;
            font-size: 12px;
        }
        .ag-hist-item-card {
            background: #ffffff;
            border: 1px solid #bfd1e8;
            border-radius: 4px;
            margin-bottom: 10px;
            box-shadow: 0 1px 2px rgba(21, 66, 139, 0.06);
            overflow: hidden;
        }
        .ag-hist-item-header {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 7px 12px;
            background: linear-gradient(to bottom, #f4f8fd 0%, #e4edf9 100%);
            border-bottom: 1px solid #c9daef;
            cursor: pointer;
            user-select: none;
        }
        .ag-hist-item-header:hover {
            background: linear-gradient(to bottom, #eef5fc 0%, #dbe8f8 100%);
        }
        .ag-hist-item-title-wrap {
            display: flex;
            align-items: center;
            gap: 8px;
            min-width: 0;
            flex: 1 1 220px;
        }
        .ag-hist-item-toggle {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 16px;
            height: 16px;
            border: 1px solid #8fb0d8;
            border-radius: 2px;
            background: #ffffff;
            color: #15428b;
            font-weight: bold;
            font-size: 11px;
            line-height: 14px;
            flex-shrink: 0;
        }
        .ag-hist-badge-item {
            background: #15428b;
            color: #ffffff;
            font-weight: bold;
            font-size: 10px;
            padding: 2px 7px;
            border-radius: 3px;
            flex-shrink: 0;
        }
        .ag-hist-badge-cod {
            background: #eef4fc;
            border: 1px solid #b5c9e2;
            color: #0f3a75;
            font-family: Consolas, monospace, sans-serif;
            font-weight: bold;
            font-size: 11px;
            padding: 1px 6px;
            border-radius: 3px;
            flex-shrink: 0;
        }
        .ag-hist-item-desc {
            font-weight: bold;
            color: #111827;
            font-size: 11px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .ag-hist-item-meta {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            font-size: 11px;
            color: #374151;
        }
        .ag-hist-pill-atual {
            background: #ecfdf5;
            border: 1px solid #a7f3d0;
            color: #065f46;
            padding: 2px 8px;
            border-radius: 3px;
            font-weight: bold;
        }
        .ag-hist-pill-qtd {
            background: #f3f4f6;
            border: 1px solid #d1d5db;
            color: #374151;
            padding: 2px 7px;
            border-radius: 10px;
            font-weight: bold;
            font-size: 10px;
        }
        .ag-hist-steps-wrap {
            padding: 10px 14px 8px 22px;
            background: #ffffff;
        }
        .ag-hist-step {
            position: relative;
            padding: 0 0 12px 18px;
            border-left: 2px solid #93b4dc;
        }
        .ag-hist-step:last-child {
            padding-bottom: 2px;
            border-left-color: transparent;
        }
        .ag-hist-step-dot {
            position: absolute;
            left: -6px;
            top: 3px;
            width: 10px;
            height: 10px;
            border-radius: 50%;
            background: #15428b;
            border: 2px solid #ffffff;
            box-shadow: 0 0 0 1px #15428b;
        }
        .ag-hist-step:first-child .ag-hist-step-dot {
            background: #0d9488;
            box-shadow: 0 0 0 1px #0d9488;
        }
        .ag-hist-step-head {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            margin-bottom: 5px;
        }
        .ag-hist-step-date {
            font-weight: bold;
            color: #15428b;
            font-size: 11px;
        }
        .ag-hist-step-user {
            background: #f1f5f9;
            border: 1px solid #cbd5e1;
            color: #334155;
            padding: 1px 6px;
            border-radius: 3px;
            font-size: 10px;
            font-weight: bold;
        }
        .ag-hist-step-motivo {
            background: #eff6ff;
            border: 1px solid #bfdbfe;
            color: #1e40af;
            padding: 1px 7px;
            border-radius: 3px;
            font-size: 10px;
            font-weight: bold;
        }
        .ag-hist-step-body {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 4px;
            padding: 6px 10px;
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .ag-hist-diff-row {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            line-height: 18px;
        }
        .ag-hist-diff-label {
            min-width: 145px;
            font-weight: bold;
            color: #475569;
        }
        .ag-hist-val-old {
            color: #991b1b;
            background: #fef2f2;
            border: 1px solid #fecaca;
            padding: 0 6px;
            border-radius: 3px;
            text-decoration: line-through;
        }
        .ag-hist-val-vazio {
            color: #64748b;
            background: #f1f5f9;
            border: 1px solid #e2e8f0;
            padding: 0 6px;
            border-radius: 3px;
            font-style: italic;
        }
        .ag-hist-arrow {
            color: #475569;
            font-weight: bold;
        }
        .ag-hist-val-new {
            color: #065f46;
            background: #ecfdf5;
            border: 1px solid #a7f3d0;
            padding: 0 6px;
            border-radius: 3px;
            font-weight: bold;
        }
        .ag-hist-delta {
            font-size: 10px;
            font-weight: bold;
            padding: 0 6px;
            border-radius: 10px;
        }
        .ag-hist-delta-adiado {
            background: #fff7ed;
            border: 1px solid #fdba74;
            color: #c2410c;
        }
        .ag-hist-delta-antecipado {
            background: #ecfdf5;
            border: 1px solid #86efac;
            color: #15803d;
        }
        .ag-hist-delta-definido {
            background: #eff6ff;
            border: 1px solid #93c5fd;
            color: #1d4ed8;
        }
        .ag-hist-delta-igual {
            background: #f3f4f6;
            border: 1px solid #d1d5db;
            color: #4b5563;
        }
        .ag-hist-step-obs {
            margin-top: 2px;
            padding-top: 4px;
            border-top: 1px dashed #dbe4ee;
            color: #475569;
            font-size: 11px;
        }

        /* ============================================================== */
        /* Chips e acoes rapidas de Dependencias (Sequencia de Operacoes) */
        /* ============================================================== */
        .ag-dep-chips-box {
            margin-top: 6px;
            padding: 7px 8px;
            background: #f4f7fc;
            border: 1px solid #bfd1e8;
            border-radius: 3px;
            font-family: tahoma, arial, verdana, sans-serif;
            font-size: 11px;
        }
        .ag-dep-chips-list {
            display: flex;
            flex-wrap: wrap;
            gap: 5px;
            min-height: 22px;
            align-items: center;
        }
        .ag-dep-chip {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 2px 7px;
            background: #eef4fc;
            border: 1px solid #8fb0d8;
            border-radius: 3px;
            color: #15428b;
            font-weight: bold;
            font-size: 11px;
            line-height: 16px;
        }
        .ag-dep-chip-orfa {
            background: #fef2f2;
            border-color: #f87171;
            color: #991b1b;
        }
        .ag-dep-chip-x {
            border: none;
            background: transparent;
            color: inherit;
            font-weight: bold;
            font-size: 11px;
            cursor: pointer;
            padding: 0 2px;
            line-height: 14px;
            opacity: 0.8;
        }
        .ag-dep-chip-x:hover {
            opacity: 1;
            color: #b91c1c;
        }
        .ag-dep-actions {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            margin-top: 6px;
            padding-top: 6px;
            border-top: 1px dashed #c9daef;
        }
        .ag-dep-action-btn {
            height: 22px;
            padding: 0 8px;
            border: 1px solid #a3bde3;
            border-radius: 3px;
            background: linear-gradient(to bottom, #ffffff 0%, #e2ecf7 100%);
            color: #15428b;
            font-family: tahoma, arial, verdana, sans-serif;
            font-size: 11px;
            font-weight: bold;
            cursor: pointer;
        }
        .ag-dep-action-btn:hover {
            background: linear-gradient(to bottom, #eaf2fd 0%, #d3e5fa 100%);
            border-color: #7da2ce;
        }
        .ag-dep-empty {
            color: #64748b;
            font-style: italic;
            font-size: 11px;
        }
    `;
    try {
        (document.head || document.documentElement).appendChild(style);
    } catch(e) {}
}

// ==========================================================================
// 8. Sistema de Captura, Armazenamento e Ocultação de OPs Bloqueadas no MRP
// ==========================================================================

function obterOpsBloqueadasMRP() {
    try {
        var str = localStorage.getItem('ERP_BLOQUEADAS_MRP') || localStorage.getItem('AG2WEB_BLOQUEADAS_MRP');
        if (str) {
            return JSON.parse(str);
        }
    } catch (e) {
        console.warn('[ERP Optimizer] Erro ao carregar ERP_BLOQUEADAS_MRP do localStorage:', e);
    }
    return {};
}

function salvarOpBloqueadaMRP(op, motivo) {
    if (!op) return;
    try {
        var mapa = obterOpsBloqueadasMRP();
        var idDoc = op.IDDoDocumento || op.NumeroCompletoDocumento || (op.NumeroDoDocumento ? String(op.NumeroDoDocumento) : 'DOC');
        var numItem = op.NumeroDoItem != null ? op.NumeroDoItem : (op.NumeroItem != null ? op.NumeroItem : 0);
        var numSub = op.NumeroDoSubItem != null ? op.NumeroDoSubItem : (op.NumeroSubItem != null ? op.NumeroSubItem : 0);
        var codOp = op.CodigoOperacao || '';
        var opcPcp = op.OpcaoPcp || '';

        var idUnico = op.ID || (idDoc + '|' + numItem + '|' + numSub + '-' + codOp + '|' + opcPcp);
        
        mapa[idUnico] = {
            id: idUnico,
            idDoDocumento: idDoc,
            numeroCompletoDocumento: op.NumeroCompletoDocumento || idDoc,
            numeroDoDocumento: op.NumeroDoDocumento || null,
            numeroItem: numItem,
            numeroSubItem: numSub,
            codigoOperacao: codOp,
            idRefProduto: op.IDRefProduto || (op.IDDoProduto ? (op.IDDoProduto + '.' + (op.RefProduto || '')) : ''),
            descricaoProduto: op.DescricaoProduto || '',
            operacao: op.Operacao || (codOp ? (codOp + '-' + (op.DescricaoOperacao || '')) : ''),
            dataBloqueio: new Date().toISOString(),
            motivo: motivo || 'Item não analisado pela rotina de MRP'
        };

        localStorage.setItem('ERP_BLOQUEADAS_MRP', JSON.stringify(mapa));
        localStorage.setItem('AG2WEB_BLOQUEADAS_MRP', JSON.stringify(mapa));
        atualizarBadgeOpsBloqueadasMRP();
        return idUnico;
    } catch(e) {
        console.error('[ERP Optimizer] Erro ao salvar op bloqueada no localStorage:', e);
    }
}

function removerOpBloqueadaMRP(idUnico) {
    try {
        var mapa = obterOpsBloqueadasMRP();
        if (mapa && mapa[idUnico]) {
            delete mapa[idUnico];
            localStorage.setItem('ERP_BLOQUEADAS_MRP', JSON.stringify(mapa));
        localStorage.setItem('AG2WEB_BLOQUEADAS_MRP', JSON.stringify(mapa));
            atualizarBadgeOpsBloqueadasMRP();
            return true;
        }
    } catch(e) {
        console.error('[ERP Optimizer] Erro ao remover op bloqueada do localStorage:', e);
    }
    return false;
}

function limparTodasOpsBloqueadasMRP() {
    try {
        localStorage.removeItem('ERP_BLOQUEADAS_MRP');
        localStorage.removeItem('AG2WEB_BLOQUEADAS_MRP');
        atualizarBadgeOpsBloqueadasMRP();
        if (typeof desmarcarCabecalhoSelecaoGrid === 'function') {
            desmarcarCabecalhoSelecaoGrid();
        }
        return true;
    } catch(e) {
        console.error('[ERP Optimizer] Erro ao limpar ERP_BLOQUEADAS_MRP:', e);
    }
    return false;
}

function isOpBloqueadaMRP(item, mapaBloqueadas) {
    if (!item || !mapaBloqueadas) return false;

    var id = item.get ? item.get('ID') : item.ID;
    var idDoc = item.get ? item.get('IDDoDocumento') : item.IDDoDocumento;
    var numDoc = item.get ? item.get('NumeroDoDocumento') : item.NumeroDoDocumento;
    var numCompl = item.get ? item.get('NumeroCompletoDocumento') : item.NumeroCompletoDocumento;
    var numItem = item.get ? item.get('NumeroDoItem') : (item.NumeroDoItem != null ? item.NumeroDoItem : item.NumeroItem);
    var numSub = item.get ? item.get('NumeroDoSubItem') : (item.NumeroDoSubItem != null ? item.NumeroDoSubItem : item.NumeroSubItem);
    var codOp = item.get ? item.get('CodigoOperacao') : item.CodigoOperacao;
    var opcPcp = item.get ? item.get('OpcaoPcp') : item.OpcaoPcp;
    var idRefProd = item.get ? item.get('IDRefProduto') : item.IDRefProduto;

    // 1. Match direto pelo ID do record se for chave
    if (id && mapaBloqueadas[id]) return true;

    // 2. Match por chave composta padrão
    var docKey = idDoc || numCompl || '';
    if (docKey) {
        var compKey = docKey + '|' + (numItem != null ? numItem : 0) + '|' + (numSub != null ? numSub : 0) + '-' + (codOp || '') + '|' + (opcPcp || '');
        if (mapaBloqueadas[compKey]) return true;
    }

    // 3. Itera o mapa para checar compatibilidade de Documento + Item
    for (var k in mapaBloqueadas) {
        if (!mapaBloqueadas.hasOwnProperty(k)) continue;
        var b = mapaBloqueadas[k];
        if (!b) continue;

        if (id && (b.id === id || k === id)) return true;

        var bDoc = b.idDoDocumento || b.numeroCompletoDocumento || (b.numeroDoDocumento ? String(b.numeroDoDocumento) : '');
        var curDoc = idDoc || numCompl || (numDoc ? String(numDoc) : '');

        if (bDoc && curDoc) {
            var mesmoDoc = (bDoc === curDoc || bDoc.indexOf(curDoc) !== -1 || curDoc.indexOf(bDoc) !== -1);
            if (mesmoDoc) {
                var bItem = b.numeroItem != null ? String(b.numeroItem) : '';
                var curItem = numItem != null ? String(numItem) : '';
                if (!bItem || !curItem || bItem === curItem) {
                    if (!b.codigoOperacao || !codOp || b.codigoOperacao === codOp) {
                        return true;
                    }
                }
            }
        }

        if (b.idRefProduto && idRefProd && b.idRefProduto === idRefProd && bDoc && curDoc && (bDoc === curDoc || bDoc.indexOf(curDoc) !== -1 || curDoc.indexOf(bDoc) !== -1)) {
            return true;
        }
    }

    return false;
}

function atualizarBadgeOpsBloqueadasMRP() {
    try {
        var mapa = obterOpsBloqueadasMRP();
        var count = Object.keys(mapa).length;
        var grid = obterGridProducaoAtivo();
        if (grid) {
            var topTb = grid.down ? grid.down('toolbar[dock="top"]') : null;
            if (topTb) {
                var btn = topTb.down ? topTb.down('#btnOpsBloqueadasMRP') : null;
                if (btn) {
                    if (count > 0) {
                        btn.setText('MRP (' + count + ')');
                        btn.show();
                    } else {
                        btn.hide();
                    }
                    if (topTb.updateLayout) topTb.updateLayout();
                }
            }
        }
    } catch(e) {}
}

function abrirJanelaOpsBloqueadasMRP() {
    var mapa = obterOpsBloqueadasMRP();
    var lista = [];
    for (var k in mapa) {
        if (mapa.hasOwnProperty(k) && mapa[k]) {
            lista.push(mapa[k]);
        }
    }

    if (lista.length === 0) {
        mostrarToastNotificacao('Nenhuma operação bloqueada por MRP no momento.');
        return;
    }

    var storeBloqueadas = Ext.create('Ext.data.Store', {
        fields: [
            'id', 'idDoDocumento', 'numeroCompletoDocumento', 'numeroDoDocumento',
            'numeroItem', 'numeroSubItem', 'codigoOperacao', 'idRefProduto',
            'descricaoProduto', 'operacao', 'dataBloqueio', 'motivo'
        ],
        data: lista
    });

    var win = Ext.create('Ext.window.Window', {
        title: 'Operações Ocultadas por Pendência no MRP (' + lista.length + ')',
        width: 780,
        height: 420,
        layout: 'fit',
        modal: true,
        draggable: true,
        resizable: true,
        bodyPadding: 5,
        items: [{
            xtype: 'grid',
            store: storeBloqueadas,
            forceFit: true,
            columns: [
                { header: 'ORP', dataIndex: 'numeroCompletoDocumento', width: 95 },
                { header: 'Item', dataIndex: 'numeroItem', width: 35, align: 'center' },
                { header: 'Cód. Prod.', dataIndex: 'idRefProduto', width: 65 },
                { header: 'Descrição do Produto', dataIndex: 'descricaoProduto', width: 140 },
                { header: 'Operação', dataIndex: 'operacao', width: 90 },
                { 
                    header: 'Data Bloqueio', 
                    dataIndex: 'dataBloqueio', 
                    width: 75,
                    renderer: function(v) {
                        if (!v) return '';
                        var d = new Date(v);
                        return Ext.Date.format(d, 'd/m/Y H:i');
                    }
                },
                {
                    xtype: 'actioncolumn',
                    header: 'Ação',
                    width: 45,
                    align: 'center',
                    items: [{
                        iconCls: 'x-grid-check-atak',
                        tooltip: 'Desbloquear e reexibir na consulta',
                        handler: function(grid, rowIndex, colIndex, actionItem, event, record) {
                            var id = record.get('id');
                            removerOpBloqueadaMRP(id);
                            storeBloqueadas.remove(record);
                            win.setTitle('Operações Ocultadas por Pendência no MRP (' + storeBloqueadas.getCount() + ')');
                            mostrarToastNotificacao('Operação desbloqueada! Recarregue a consulta para reexibi-la.');
                            if (storeBloqueadas.getCount() === 0) {
                                win.close();
                            }
                        }
                    }]
                }
            ]
        }],
        buttons: [
            {
                text: 'Limpar Todas e Reexibir no Painel',
                iconCls: 'cancelar',
                cls: 'ag-btn-extjs',
                handler: function() {
                    Ext.Msg.confirm(
                        'Confirmar Desbloqueio',
                        'Deseja remover todas as ' + lista.length + ' operações da lista de bloqueadas no MRP e recarregar a busca?',
                        function(btn) {
                            if (btn === 'yes') {
                                limparTodasOpsBloqueadasMRP();
                                win.close();
                                mostrarToastNotificacao('Todas as operações foram desbloqueadas!');
                                var g = obterGridProducaoAtivo();
                                if (g) {
                                    var pt = g.down ? g.down('pagingtoolbar') : null;
                                    if (pt) pt.doRefresh();
                                    else if (g.getStore) g.getStore().load();
                                }
                            }
                        }
                    );
                }
            },
            {
                text: 'Fechar',
                handler: function() {
                    win.close();
                }
            }
        ]
    });

    win.show();
}

// Desmarca o checkbox "Marcar Todas" do cabeçalho do grid e limpa qualquer seleção ativa
function desmarcarCabecalhoSelecaoGrid(grid) {
    try {
        var grids = [];
        if (grid) {
            grids.push(grid);
        }
        var ativo = (typeof obterGridProducaoAtivo === 'function') ? obterGridProducaoAtivo() : null;
        if (ativo && grids.indexOf(ativo) === -1) {
            grids.push(ativo);
        }
        if (window.Ext && window.Ext.ComponentQuery) {
            try {
                var todosGrids = window.Ext.ComponentQuery.query('grid') || [];
                todosGrids.forEach(function(g) {
                    if (g && !g.isDestroyed && grids.indexOf(g) === -1) {
                        grids.push(g);
                    }
                });
            } catch(e) {}
        }

        grids.forEach(function(g) {
            try {
                if (!g || g.isDestroyed) return;
                var sm = g.getSelectionModel ? g.getSelectionModel() : null;
                if (sm) {
                    if (typeof sm.deselectAll === 'function') {
                        sm.deselectAll(true);
                    }
                    if (typeof sm.clearSelections === 'function') {
                        sm.clearSelections();
                    }
                    if (sm.selected && typeof sm.selected.clear === 'function') {
                        sm.selected.clear();
                    }
                    if (typeof sm.toggleUiHeader === 'function') {
                        sm.toggleUiHeader(false);
                    }
                    if (typeof sm.updateHeaderState === 'function') {
                        sm.updateHeaderState();
                    }
                }

                // Desmarca visualmente no HeaderContainer e componentes de coluna ExtJS
                var headerCt = g.headerCt || (g.getView && g.getView().headerCt) || (g.down ? g.down('headercontainer') : null);
                if (headerCt) {
                    var cols = (typeof headerCt.getGridColumns === 'function' ? headerCt.getGridColumns() : null) || (headerCt.items && headerCt.items.items) || [];
                    cols.forEach(function(col) {
                        if (!col) return;
                        if (col.isCheckerHd || (col.cls && col.cls.indexOf('checker') !== -1) || (col.hasCls && col.hasCls('x-grid-hd-checker-on'))) {
                            if (typeof col.removeCls === 'function') {
                                col.removeCls('x-grid-hd-checker-on');
                            }
                            if (col.el && typeof col.el.removeCls === 'function') {
                                col.el.removeCls('x-grid-hd-checker-on');
                            }
                        }
                    });
                }

                // Desmarca nós DOM pertencentes ao grid
                if (g.el && g.el.dom) {
                    g.el.dom.querySelectorAll('.x-grid-hd-checker-on').forEach(function(el) {
                        el.classList.remove('x-grid-hd-checker-on');
                    });
                    g.el.dom.querySelectorAll('.x-grid-row-selected, .x-grid-row-checker-on').forEach(function(el) {
                        el.classList.remove('x-grid-row-selected');
                        el.classList.remove('x-grid-row-checker-on');
                    });
                }
            } catch(e) {}
        });

        // Limpa qualquer checkbox de cabeçalho restante no documento inteiro
        document.querySelectorAll('.x-grid-hd-checker-on').forEach(function(el) {
            el.classList.remove('x-grid-hd-checker-on');
        });

        // Ticks de garantia assíncrona contra renderizadores internos do ExtJS
        setTimeout(function() {
            try {
                document.querySelectorAll('.x-grid-hd-checker-on').forEach(function(el) {
                    el.classList.remove('x-grid-hd-checker-on');
                });
                grids.forEach(function(g) {
                    if (g && !g.isDestroyed && g.getSelectionModel) {
                        var s = g.getSelectionModel();
                        if (s && typeof s.toggleUiHeader === 'function') s.toggleUiHeader(false);
                        if (s && typeof s.updateHeaderState === 'function') s.updateHeaderState();
                    }
                });
            } catch(e) {}
        }, 50);

        setTimeout(function() {
            try {
                document.querySelectorAll('.x-grid-hd-checker-on').forEach(function(el) {
                    el.classList.remove('x-grid-hd-checker-on');
                });
            } catch(e) {}
        }, 200);

    } catch(err) {
        console.warn('[ERP Optimizer] Erro ao desmarcar botão de marcar todas:', err);
    }
}

function tratarPossivelErroMRP(response, options) {
    try {
        if (!response) return;
        var respText = response.responseText || '';
        if (!respText) return;

        var ehErroMRP = (
            respText.indexOf('rotina de MRP') !== -1 ||
            respText.indexOf('não analisado(s) pelo MRP') !== -1 ||
            respText.indexOf('não analisado pelo MRP') !== -1 ||
            respText.indexOf('não foi completamente analisado') !== -1 ||
            (respText.indexOf('MRP') !== -1 && (respText.indexOf('Liberação por PCP') !== -1 || respText.indexOf('não está configurada corretamente') !== -1))
        );

        if (!ehErroMRP) return;

        console.warn('[ERP Optimizer] Erro de MRP interceptado ao liberar!', respText);

        limparMascarasOrfas();
        if (window.Ext && window.Ext.Msg && typeof window.Ext.Msg.hide === 'function') {
            try { window.Ext.Msg.hide(); } catch(e){}
        }

        var tentativa = (window.__ERP_ULTIMA_TENTATIVA_LIBERACAO && Array.isArray(window.__ERP_ULTIMA_TENTATIVA_LIBERACAO.projecoes))
            ? window.__ERP_ULTIMA_TENTATIVA_LIBERACAO.projecoes
            : [];

        var afetadas = [];

        var matchOrp = respText.match(/Ordem de Produção\s+([^\s\r\n]+)\s+não está configurada/i);
        var orpEncontrada = matchOrp ? matchOrp[1].trim() : null;

        var matchItem = respText.match(/Item\s+([0-9]+(?:\.[0-9A-Za-z]+)?)\s*-\s*([^não\r\n]+)\s+não foi completamente analisado/i);
        var prodEncontrado = matchItem ? matchItem[1].trim() : null;

        if (tentativa.length > 0) {
            tentativa.forEach(function(p) {
                var match = false;
                if (orpEncontrada) {
                    if (p.NumeroCompletoDocumento === orpEncontrada || 
                        String(p.NumeroDoDocumento) === orpEncontrada || 
                        p.IDDoDocumento === orpEncontrada ||
                        (p.NumeroCompletoDocumento && p.NumeroCompletoDocumento.indexOf(orpEncontrada) !== -1)) {
                        match = true;
                    }
                }
                if (prodEncontrado) {
                    var ref = p.IDRefProduto || (p.IDDoProduto ? (p.IDDoProduto + '.' + (p.RefProduto || '')) : '');
                    if (ref === prodEncontrado || p.IDDoProduto === prodEncontrado) {
                        match = true;
                    }
                }
                if (!match && orpEncontrada && respText.indexOf(p.NumeroCompletoDocumento) !== -1) {
                    match = true;
                }
                if (match) {
                    afetadas.push(p);
                }
            });

            if (afetadas.length === 0 && tentativa.length === 1) {
                afetadas = tentativa;
            }
            if (afetadas.length === 0) {
                afetadas = tentativa;
            }
        }

        // Se ainda vazio, procura no store do grid pela ORP/produto
        if (afetadas.length === 0 && (orpEncontrada || prodEncontrado)) {
            var g = obterGridProducaoAtivo();
            if (g && g.getStore) {
                g.getStore().each(function(rec) {
                    var p = rec.data || rec;
                    if (orpEncontrada && (p.NumeroCompletoDocumento === orpEncontrada || String(p.NumeroDoDocumento) === orpEncontrada || p.IDDoDocumento === orpEncontrada)) {
                        afetadas.push(p);
                    } else if (prodEncontrado && (p.IDRefProduto === prodEncontrado || (p.IDDoProduto + '.' + p.RefProduto) === prodEncontrado)) {
                        afetadas.push(p);
                    }
                });
            }
        }

        var nomesDocumentos = [];
        afetadas.forEach(function(op) {
            salvarOpBloqueadaMRP(op, 'Não analisado pelo MRP');
            var docNome = op.NumeroCompletoDocumento || (op.NumeroDoDocumento ? ('ORP ' + op.NumeroDoDocumento) : 'Item');
            if (nomesDocumentos.indexOf(docNome) === -1) {
                nomesDocumentos.push(docNome);
            }
        });

        // Remove imediatamente do store do grid ativo
        var grid = obterGridProducaoAtivo();
        if (grid && grid.getStore) {
            var store = grid.getStore();
            var bloqueadas = obterOpsBloqueadasMRP();
            var recsParaRemover = [];
            store.each(function(rec) {
                var d = rec.data || rec;
                if (isOpBloqueadaMRP(d, bloqueadas)) {
                    recsParaRemover.push(rec);
                }
            });
            if (recsParaRemover.length > 0) {
                store.remove(recsParaRemover);
                if (store.totalCount) {
                    store.totalCount = Math.max(0, store.totalCount - recsParaRemover.length);
                }
                var pt = grid.down ? grid.down('pagingtoolbar') : null;
                if (pt && typeof pt.onLoad === 'function') {
                    pt.onLoad();
                }
            }
        }

        // Remove do cache de liberação
        if (window.__ERP_CACHE_LIBERACAO && Array.isArray(window.__ERP_CACHE_LIBERACAO.registros)) {
            var bloqueadas = obterOpsBloqueadasMRP();
            window.__ERP_CACHE_LIBERACAO.registros = window.__ERP_CACHE_LIBERACAO.registros.filter(function(item) {
                return !isOpBloqueadaMRP(item, bloqueadas);
            });
            if (window.__ERP_CACHE_LIBERACAO.totalReal) {
                window.__ERP_CACHE_LIBERACAO.totalReal = window.__ERP_CACHE_LIBERACAO.registros.length;
            }
        }

        // Desmarca imediatamente o botão de marcar todas do cabeçalho e qualquer seleção restante
        desmarcarCabecalhoSelecaoGrid(grid);

        atualizarBadgeOpsBloqueadasMRP();

        var txtDocs = nomesDocumentos.length > 0 ? nomesDocumentos.join(', ') : 'Operação';
        mostrarToastNotificacao('<b>' + txtDocs + '</b> retida por pendência no MRP e ocultada da lista.<br>Armazenada para permitir liberar as demais sem travamentos!');

    } catch (err) {
        console.error('[ERP Optimizer] Erro ao tratar erro de MRP:', err);
    }
}

function hookCustomMessageBox() {
    try {
        if (window.GMF && window.GMF.servico && window.GMF.servico.Util && window.GMF.servico.Util.Funcoes) {
            var fns = window.GMF.servico.Util.Funcoes;
            if (typeof fns.customMessageBox === 'function' && !fns.customMessageBox._hookMRP) {
                var origCustomMsg = fns.customMessageBox;
                fns.customMessageBox = function(titulo, msg, icone) {
                    if (typeof msg === 'string') {
                        var ehMRP = (
                            msg.indexOf('rotina de MRP') !== -1 ||
                            msg.indexOf('não analisado(s) pelo MRP') !== -1 ||
                            msg.indexOf('não analisado pelo MRP') !== -1 ||
                            msg.indexOf('não foi completamente analisado') !== -1
                        );
                        if (ehMRP) {
                            msg = msg + '<br><br><span style="color:#15428b;font-weight:bold;">ERP Optimizer:</span> Esta operação foi retida no armazenamento da extensão e ocultada da tela para você continuar liberando as demais.';
                            limparMascarasOrfas();
                        }
                    }
                    return origCustomMsg.call(this, titulo, msg, icone);
                };
                fns.customMessageBox._hookMRP = true;
            }
        }
    } catch(e) {}
}

function removerBotaoFlutuante() {
    try {
        var idBtn = 'erp_btn_flutuante_finalizar';
        var existente = document.getElementById(idBtn);
        if (existente) {
            existente.remove();
        }
        var todosFlutuantes = document.querySelectorAll('[id*="btn_flutuante"]');
        todosFlutuantes.forEach(function(el) { el.remove(); });
    } catch(e) {}
}

function htmlEncodeSeguro(str) {
    if (str === undefined || str === null) return '';
    if (window.Ext && window.Ext.String && window.Ext.String.htmlEncode) {
        return window.Ext.String.htmlEncode(String(str));
    }
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Renderer ultrarrápido para botão Finalizar: retorna string HTML pura sem instanciar Ext.Button
function renderizarBotaoFinalizarInline(val, metaData, record, rowIndex) {
    if (!record) return '';
    var est = record.get ? record.get('Estagio') : (record.data ? record.data.Estagio : record.Estagio);
    var estDesc = record.get ? record.get('EstagioProducao') : (record.data ? record.data.EstagioProducao : record.EstagioProducao);

    if (est == 107 || est == '107' || estDesc == 'ORP Finalizada' || estDesc == 'Finalizada') {
        return '<span style="color: #15428b; font-weight: bold; font-size: 10px; display: inline-block; line-height: 16px;">Finalizada</span>';
    }

    var recId = (record.internalId !== undefined && record.internalId !== null) ? htmlEncodeSeguro(record.internalId) : '';
    var idDoc = (record.get && record.get('ID')) ? htmlEncodeSeguro(record.get('ID')) : '';
    var rowIdx = (typeof rowIndex === 'number') ? rowIndex : '';

    return '<button type="button" class="ag-btn-finalizar-inline" data-recid="' + recId + '" data-id="' + idDoc + '" data-rowidx="' + rowIdx + '" title="Finalizar esta ordem de produção">Finalizar</button>';
}

// Renderer ultrarrápido para Apontamento: retorna string HTML/CSS pura sem instanciar Ext.ProgressBar
function renderizarProgressBarInline(value, metaData, record) {
    var num = parseFloat(value) || 0;
    var pct = Math.max(0, Math.min(100, Math.round(num)));
    var status = (record && record.get) ? (record.get('StatusApontamento') || (pct + '%')) : (pct + '%');
    var texto = htmlEncodeSeguro(status);

    return '<div class="ag-prog-bar-container" title="' + texto + '">' +
           '<div class="ag-prog-bar-fill" style="width: ' + pct + '%;"></div>' +
           '<div class="ag-prog-bar-text">' + texto + '</div>' +
           '</div>';
}

// Ouvinte de clique delegado único no grid para capturar os botões inline instantâneos
function configurarCliqueDelegadoFinalizar(grid) {
    if (!grid || grid._cliqueDelegadoFinalizarConfigurado) return;

    var el = extrairDom(grid);
    if (!el) {
        if (grid.on) {
            grid.on('afterrender', function() {
                configurarCliqueDelegadoFinalizar(grid);
            }, null, { single: true });
        }
        return;
    }

    grid._cliqueDelegadoFinalizarConfigurado = true;

    el.addEventListener('click', function(e) {
        var btn = e.target && e.target.closest ? e.target.closest('.ag-btn-finalizar-inline') : null;
        if (!btn) return;

        e.preventDefault();
        e.stopPropagation();

        var recId = btn.getAttribute('data-recid');
        var idDoc = btn.getAttribute('data-id');
        var rowIdx = btn.getAttribute('data-rowidx');
        var store = grid.getStore ? grid.getStore() : null;
        if (!store) return;

        var record = null;
        if (recId && store.getByInternalId) {
            record = store.getByInternalId(recId);
        }
        if (!record && idDoc && store.findRecord) {
            record = store.findRecord('ID', idDoc);
        }
        if (!record && rowIdx !== null && rowIdx !== undefined && rowIdx !== '') {
            var idx = parseInt(rowIdx, 10);
            if (!isNaN(idx) && store.getAt) {
                record = store.getAt(idx);
            }
        }

        if (record) {
            executarFinalizacaoIndividual(record, grid);
        }
    }, true);
}

// Ouvinte universal de clique em botões Finalizar inline no documento inteiro
document.addEventListener('click', function(e) {
    var btn = e.target && e.target.closest ? e.target.closest('.ag-btn-finalizar-inline') : null;
    if (!btn) return;

    e.preventDefault();
    e.stopPropagation();

    var grid = obterGridProducaoAtivo();
    if (!grid) return;

    var recId = btn.getAttribute('data-recid');
    var idDoc = btn.getAttribute('data-id');
    var rowIdx = btn.getAttribute('data-rowidx');
    var store = grid.getStore ? grid.getStore() : null;
    if (!store) return;

    var record = null;
    if (recId && store.getByInternalId) {
        record = store.getByInternalId(recId);
    }
    if (!record && idDoc && store.findRecord) {
        record = store.findRecord('ID', idDoc);
    }
    if (!record && rowIdx !== null && rowIdx !== undefined && rowIdx !== '') {
        var idx = parseInt(rowIdx, 10);
        if (!isNaN(idx) && store.getAt) {
            record = store.getAt(idx);
        }
    }

    if (record) {
        executarFinalizacaoIndividual(record, grid);
    }
}, true);

// Identifica se a coluna é a coluna do botão Finalizar com 100% de precisão (mesmo com forceFit)
function isColunaDoBotaoFinalizar(col, grid) {
    if (!col) return false;

    // Se a coluna possuir dataIndex definido (como 'Acao', 'Usuario', etc.), NUNCA é a coluna do botão Finalizar!
    if (col.dataIndex && String(col.dataIndex).trim() !== '') {
        return false;
    }

    // Se o grid for fornecido ou inferido e NÃO for o de produção, rejeita categoricamente
    var targetGrid = grid || col.grid || (col.up && col.up('grid')) || (col.ownerCt && (col.ownerCt.grid || col.ownerCt.panel || (col.ownerCt.up && col.ownerCt.up('grid'))));
    if (!targetGrid || !isGridDeProducao(targetGrid)) {
        return false;
    }

    var txt = String(col.text || col.header || '').trim();

    // Blacklist explícita de nomes de colunas que NUNCA são o botão Finalizar
    var blacklist = [
        'dependências', 'dependencias', 'operações', 'operacoes', 'código', 'codigo',
        'descrição', 'descricao', 'item', 'posto', 'quantidade', 'status', 'tipo',
        'autorizar', 'liberar', 'estoque', 'saldo', 'unidade', 'preço', 'preco',
        'valor', 'data', 'dt. movto.', 'dt. aut.', 'dt. previsão inicial', 'dt. previsão final',
        'cliente', 'cód. est.', 'cód.'
    ];
    var txtLower = txt.toLowerCase();
    for (var b = 0; b < blacklist.length; b++) {
        if (txtLower === blacklist[b]) {
            return false;
        }
    }

    // 1. Inspeciona o código fonte do renderer original da coluna no ERP
    if (col.renderer && typeof col.renderer === 'function') {
        try {
            var fnStr = col.renderer.toString();
            if (fnStr.indexOf('FinalizarProducao') !== -1 || fnStr.indexOf('LookupDeMotivo') !== -1 || 
               (fnStr.indexOf('Finalizar') !== -1 && (fnStr.indexOf('Button') !== -1 || fnStr.indexOf('btn') !== -1))) {
                return true;
            }
        } catch(e) {}
    }

    if (col._rendererOtimizadoFinalizar) {
        return isGridDeProducao(targetGrid);
    }

    // 2. Regra estrutural do ERP: APENAS no Grid de Produção, coluna centralizada SEM dataIndex e sem texto ou com texto Ação/Finalizar
    if (col.align === 'center' && (!col.dataIndex || col.dataIndex === '') && 
        col.xtype !== 'actioncolumn' && col.xtype !== 'checkcolumn' && (txt === '' || txt === 'Ação' || txt === 'Finalizar')) {
        return true;
    }

    return false;
}

// Identifica se a coluna é a de Apontamento (barra de progresso)
function isColunaDeApontamento(col, grid) {
    if (!col) return false;

    var targetGrid = grid || col.grid || (col.up && col.up('grid')) || (col.ownerCt && (col.ownerCt.grid || col.ownerCt.panel || (col.ownerCt.up && col.ownerCt.up('grid'))));
    if (targetGrid && !isGridDeProducao(targetGrid)) {
        return false;
    }

    if (col.dataIndex === 'TotalEmPercentualApontado') return true;

    var txt = String(col.text || col.header || '').trim();
    if (txt === 'Apontamento') return true;

    if (col._rendererOtimizadoProgressBar) {
        return targetGrid ? isGridDeProducao(targetGrid) : true;
    }

    if (col.renderer && typeof col.renderer === 'function') {
        try {
            var fnStr = col.renderer.toString();
            if (fnStr.indexOf('progressbar') !== -1 || fnStr.indexOf('StatusApontamento') !== -1) {
                return true;
            }
        } catch(e) {}
    }

    return false;
}

// Otimiza colunas de um grid já instanciado ou visível sem tocar em protótipos ou callParent
function otimizarColunasGrid(grid) {
    if (!grid || !isGridDeProducao(grid)) return;

    var colecoesDeColunas = [];
    if (grid.headerCt && typeof grid.headerCt.getGridColumns === 'function') {
        try { colecoesDeColunas.push(grid.headerCt.getGridColumns()); } catch(e) {}
    }
    if (grid.headerCt && grid.headerCt.items && grid.headerCt.items.items) {
        colecoesDeColunas.push(grid.headerCt.items.items);
    }
    if (Array.isArray(grid.columns)) {
        colecoesDeColunas.push(grid.columns);
    }
    if (grid.getView && grid.getView().headerCt && typeof grid.getView().headerCt.getGridColumns === 'function') {
        try { colecoesDeColunas.push(grid.getView().headerCt.getGridColumns()); } catch(e) {}
    }

    var alterouAlguma = false;

    for (var c = 0; c < colecoesDeColunas.length; c++) {
        var cols = colecoesDeColunas[c];
        if (!cols || !cols.length) continue;

        for (var i = 0; i < cols.length; i++) {
            var col = cols[i];
            if (!col) continue;

            // 1. Apontamento (ProgressBar)
            if (isColunaDeApontamento(col, grid)) {
                if (col.renderer !== renderizarProgressBarInline) {
                    col.renderer = renderizarProgressBarInline;
                    col.origRenderer = renderizarProgressBarInline;
                    col._rendererOtimizadoProgressBar = true;
                    alterouAlguma = true;
                }
            }

            // 2. Botão Finalizar
            if (isColunaDoBotaoFinalizar(col, grid)) {
                if (col.renderer !== renderizarBotaoFinalizarInline) {
                    if (!col._origRendererSalvo) {
                        col._origRendererSalvo = true;
                        col.origRenderer = col.renderer;
                    }
                    col._headerOriginal = col._headerOriginal || col.text || col.header;
                    if (typeof col.setText === 'function') {
                        col.setText('Ação');
                    } else {
                        col.text = 'Ação';
                        col.header = 'Ação';
                    }
                    col.renderer = renderizarBotaoFinalizarInline;
                    col._rendererOtimizadoFinalizar = true;
                    alterouAlguma = true;
                }
            }

            // 3. Ordenacao de Colunas com dataIndex
            if (col.dataIndex && String(col.dataIndex).trim() !== '') {
                col.sortable = true;
                col.possibleSortStates = ['ASC', 'DESC'];
            }
        }
    }

    configurarCliqueDelegadoFinalizar(grid);
    configurarOrdenacaoGridProducao(grid);

    // Conecta ouvinte no beforerefresh da view para garantir colunas leves antes de qualquer renderização
    try {
        if (!grid._viewListenerOtimizado && grid.getView) {
            var v = grid.getView();
            if (v && v.on) {
                grid._viewListenerOtimizado = true;
                v.on('beforerefresh', function() {
                    otimizarColunasGrid(grid);
                });
            }
        }
    } catch(e) {}

    // Se houve alteração de renderer em grid com dados renderizados, atualiza a view instantaneamente
    if (alterouAlguma && grid.rendered && grid.getView && grid.getView().refresh && !grid._emProcessamentoRefresh) {
        try {
            grid._emProcessamentoRefresh = true;
            var store = grid.getStore ? grid.getStore() : null;
            if (store && store.getCount && store.getCount() > 0) {
                grid.getView().refresh();
            }
        } catch(e) {} finally {
            grid._emProcessamentoRefresh = false;
        }
    }
}

// Otimiza as colunas de todas as instâncias de Grid de Produção presentes na aplicação
function otimizarColunasDeTodosOsGrids() {
    if (!window.Ext) return;
    try {
        var gridsEncontrados = [];
        var idsVistos = {};

        function registrarGrid(g) {
            if (g && g.id && !idsVistos[g.id] && isGridDeProducao(g)) {
                idsVistos[g.id] = true;
                gridsEncontrados.push(g);
            }
        }

        // 1. ComponentQuery genérico e específico
        if (window.Ext.ComponentQuery) {
            var seletores = [
                'listviewdepaineldecontroledeproducao',
                '[itemId="listOrdensDeProducaoParaControle"]',
                '[itemid="listOrdensDeProducaoParaControle"]',
                'gridpanel'
            ];
            seletores.forEach(function(sel) {
                try {
                    var list = window.Ext.ComponentQuery.query(sel) || [];
                    list.forEach(function(item) {
                        var target = (item.isXType && (item.isXType('grid') || item.isXType('gridpanel'))) ? item : (item.grid || item.ownerCt || item);
                        if (target && isGridDeProducao(target)) registrarGrid(target);
                    });
                } catch(e) {}
            });
        }

        // 2. ComponentManager (varre todos os componentes instanciados no app)
        if (window.Ext.ComponentManager && window.Ext.ComponentManager.each) {
            try {
                window.Ext.ComponentManager.each(function(id, cmp) {
                    if (cmp && (cmp.isXType && (cmp.isXType('grid') || cmp.isXType('gridpanel')) || cmp.columns)) {
                        if (isGridDeProducao(cmp)) registrarGrid(cmp);
                    }
                });
            } catch(e) {}
        }

        for (var i = 0; i < gridsEncontrados.length; i++) {
            otimizarColunasGrid(gridsEncontrados[i]);
        }

        // Garante limpeza de qualquer outro grid que não seja de Produção
        limparElementosInjetadosDeOutrosGrids();
    } catch(e) {}
}

// Filtra as OPs em memória instantaneamente quando o usuário alterna o Modo Liberação
function aplicarFiltroModoLiberacaoEmMemoria(grid, isModoLiberacaoAtivo) {
    if (!grid || !window.__ERP_CACHE_LIBERACAO) return false;

    var brutos = window.__ERP_CACHE_LIBERACAO.todosRegistrosBrutos;
    if (!Array.isArray(brutos) || brutos.length === 0) {
        brutos = window.__ERP_CACHE_LIBERACAO.registros;
    }
    if (!Array.isArray(brutos) || brutos.length === 0) return false;

    var bloqueadas = typeof obterOpsBloqueadasMRP === 'function' ? obterOpsBloqueadasMRP() : {};
    var filtrados = brutos.filter(function(item) {
        if (!item) return false;
        if (typeof isOpBloqueadaMRP === 'function' && isOpBloqueadaMRP(item, bloqueadas)) return false;
        if (isModoLiberacaoAtivo) {
            return item.PossuiDependencia === false;
        }
        return true;
    });

    var store = grid.getStore ? grid.getStore() : null;
    var sorterAtivo = (store && store.sorters && store.sorters.first) ? store.sorters.first() : null;
    if (sorterAtivo && sorterAtivo.property) {
        filtrados.sort(function(a, b) {
            return compararValoresGridProducao(a, b, sorterAtivo.property, sorterAtivo.direction);
        });
    } else {
        var ordenacaoData = sessionStorage.getItem('ORDENACAO_DATA_OP') || localStorage.getItem('ORDENACAO_DATA_OP') || 'padrao';
        if (ordenacaoData === 'desc' || ordenacaoData === 'asc') {
            filtrados.sort(function(a, b) {
                return compararValoresGridProducao(a, b, 'DataDeMovimentacao', ordenacaoData);
            });
        }
    }

    window.__ERP_CACHE_LIBERACAO.registros = filtrados;
    window.__ERP_CACHE_LIBERACAO.isModoLiberacao = isModoLiberacaoAtivo;

    if (store) {
        store.totalCount = filtrados.length;
        if (typeof store.loadData === 'function') {
            store.loadData(filtrados.slice(0, 500));
        }
    }

    var pt = grid.down ? grid.down('pagingtoolbar') : null;
    if (pt && typeof pt.onLoad === 'function') {
        pt.onLoad();
    }

    if (isModoLiberacaoAtivo) {
        mostrarToastNotificacao('<b>' + filtrados.length.toLocaleString('pt-BR') + '</b> OPs sem dependência (filtrado instantaneamente)');
    } else {
        mostrarToastNotificacao('<b>' + filtrados.length.toLocaleString('pt-BR') + '</b> OPs totais exibidas');
    }
    return true;
}

function atualizarElementosDoGrid(grid) {
    if (!grid || !grid.rendered || grid.isDestroyed || !isGridDeProducao(grid)) return;
    
    injetarEstilosPersonalizados();
    removerBotaoFlutuante();
    preencherDatasPadraoProducao();

    // Se não houver busca em andamento, garante que os controles estejam liberados
    if (!window.__ERP_BUSCA_EM_ANDAMENTO && typeof window.__ERP_DESBLOQUEAR_INTERFACE === 'function') {
        window.__ERP_DESBLOQUEAR_INTERFACE();
    }

    // 1. Sincroniza limite para 500 registros
    sincronizarGridPara500(grid);

    // 2. Injeta botão no rodapé da tabela (PagingToolbar)
    var pt = grid.down ? grid.down('pagingtoolbar') : null;
    if (pt) {
        pt.pageSize = 500;

        var btnExistentePt = pt.down ? pt.down('#btnFinalizarSelecionadasPt') : null;
        if (!btnExistentePt) {
            try {
                pt.add([
                    { xtype: 'tbseparator', itemId: 'sepFinalizarPt' },
                    {
                        xtype: 'button',
                        itemId: 'btnFinalizarSelecionadasPt',
                        text: 'Finalizar Selecionadas',
                        iconCls: 'finalizar',
                        tooltip: 'Finalizar ordens de produção selecionadas em lote',
                        cls: 'ag-btn-extjs',
                        handler: function() {
                            dispararFluxoFinalizacaoLote();
                        }
                    }
                ]);
                if (pt.updateLayout) pt.updateLayout();
            } catch(e) {}
        } else {
            // Remove separadores duplicados do rodape se existirem
            try {
                var sepsPt = pt.query ? pt.query('#sepFinalizarPt') : [];
                if (sepsPt && sepsPt.length > 1) {
                    for (var sp = 1; sp < sepsPt.length; sp++) {
                        pt.remove(sepsPt[sp], true);
                    }
                }
            } catch(e) {}
        }
    }

    // 3. Injeta checkbox de Modo Liberação e botão na barra de ferramentas superior (tbar com Pesquisar)
    var topTb = grid.down ? grid.down('toolbar[dock="top"]') : null;
    if (topTb) {
        // Remove apenas itens orfãos legados específicos, NUNCA componentes nativos como o Label Pesquisar
        var itensParaRemover = [];
        if (topTb.items && topTb.items.each) {
            topTb.items.each(function(item) {
                if (!item) return;
                var id = String(item.itemId || item.id || '');
                if (id === 'btnFinalizarAntigo' || (id !== 'btnFinalizarSelecionadasTop' && item.text && typeof item.text === 'string' && item.text.indexOf('Finalizar Selecionadas') !== -1)) {
                    itensParaRemover.push(item);
                }
            });
        }
        itensParaRemover.forEach(function(it) {
            try { topTb.remove(it, true); } catch(e) {}
        });

        var chkExistente = topTb.down ? topTb.down('#chkModoLiberacaoTop') : null;
        var btnExistenteTop = topTb.down ? topTb.down('#btnFinalizarSelecionadasTop') : null;

        // A. Injeta ou sincroniza o Checkbox do Modo Liberação de OP
        if (!chkExistente) {
            try {
                var isModoAtivo = (sessionStorage.getItem('MODO_LIBERACAO_OP') || localStorage.getItem('MODO_LIBERACAO_OP')) === 'true';
                
                var chkComp = Ext.create('Ext.form.field.Checkbox', {
                    itemId: 'chkModoLiberacaoTop',
                    boxLabel: 'Modo Liberação de OP',
                    tooltip: 'Filtra todas as OPs da busca ocultando as que possuem dependências anteriores',
                    checked: isModoAtivo,
                    width: 165,
                    cls: 'ag-checkbox-extjs',
                    listeners: {
                        change: function(campo, novoValor) {
                            if (window.__ERP_BUSCA_EM_ANDAMENTO) {
                                campo.suspendEvents(false);
                                campo.setValue(!novoValor);
                                campo.resumeEvents();
                                mostrarToastNotificacao('Aguarde a busca atual concluir antes de alterar o Modo Liberação.', '#d97706');
                                return;
                            }
                            var isAtivo = !!novoValor;
                            var valStr = String(isAtivo);
                            sessionStorage.setItem('MODO_LIBERACAO_OP', valStr);
                            localStorage.setItem('MODO_LIBERACAO_OP', valStr);
                            sessionStorage.setItem('ULTIMO_CLIQUE_MANUAL', String(Date.now()));
                            
                            try {
                                if (window.chrome && window.chrome.storage && window.chrome.storage.local) {
                                    window.chrome.storage.local.set({ modoLiberacao: isAtivo });
                                }
                            } catch(e) {}

                            window.dispatchEvent(new CustomEvent('erp_modo_liberacao_alterado', { detail: { ativo: isAtivo } }));
                            window.dispatchEvent(new CustomEvent('ag2web_modo_liberacao_alterado', { detail: { ativo: isAtivo } }));

                            var store = grid.getStore ? grid.getStore() : null;
                            var pt = grid.down ? grid.down('pagingtoolbar') : null;
                            var countStore = (store && typeof store.getCount === 'function') ? store.getCount() : 0;
                            var totalCount = (store && typeof store.getTotalCount === 'function') ? store.getTotalCount() : (store ? store.totalCount : 0);
                            var temDadosNoGrid = (countStore > 0) || (totalCount > 0);
                            var temCacheMemoria = window.__ERP_CACHE_LIBERACAO && Array.isArray(window.__ERP_CACHE_LIBERACAO.registros) && window.__ERP_CACHE_LIBERACAO.registros.length > 0;

                            // 1. Grid ainda não foi consultado ou está vazio: salva o estado e não faz requisição vazia
                            if (!temDadosNoGrid && !temCacheMemoria) {
                                mostrarToastNotificacao(isAtivo ? 'Modo Liberação ativado. Clique em "Buscar" para carregar as OPs.' : 'Modo Liberação desativado.');
                                return;
                            }

                            // 2. Se já possuímos os dados em cache na memória, filtra instantaneamente sem requisição de rede
                            if (temCacheMemoria && typeof aplicarFiltroModoLiberacaoEmMemoria === 'function') {
                                if (aplicarFiltroModoLiberacaoEmMemoria(grid, isAtivo)) {
                                    return;
                                }
                            }

                            // 3. Se existem dados no grid mas sem cache em memória, dispara a busca pelos controles do formulário
                            window.__ERP_CACHE_LIBERACAO = null;
                            var btnBuscar = window.Ext && window.Ext.ComponentQuery ? window.Ext.ComponentQuery.query('button[text="Buscar"], button[text*="Buscar"], button[tooltip*="Buscar"], button[iconCls*="Pesquisar"]')[0] : null;
                            if (btnBuscar && !btnBuscar.disabled && btnBuscar.handler) {
                                btnBuscar.handler.call(btnBuscar.scope || btnBuscar, btnBuscar);
                            } else if (pt) {
                                pt.doRefresh();
                            } else if (store) {
                                store.loadPage(1);
                            }
                        }
                    }
                });

                var progressoComp = Ext.create('Ext.Component', {
                    itemId: 'lblProgressoChunksTop',
                    cls: 'ag-progresso-toolbar',
                    hidden: true,
                    html: ''
                });

                var mapaBloqInicial = obterOpsBloqueadasMRP();
                var qtdBloqInicial = Object.keys(mapaBloqInicial).length;
                var btnMrpComp = Ext.create('Ext.button.Button', {
                    itemId: 'btnOpsBloqueadasMRP',
                    text: 'MRP (' + qtdBloqInicial + ')',
                    tooltip: 'Operações com pendência de MRP ocultadas (clique para listar ou restaurar)',
                    cls: 'ag-btn-mrp',
                    margin: '0 16 0 8',
                    hidden: qtdBloqInicial === 0,
                    handler: function() {
                        abrirJanelaOpsBloqueadasMRP();
                    }
                });

                var campoPesq = topTb.down('[itemid="CampoDePesquisa"]') || topTb.down('[name="searchField"]');
                var idxInsert = campoPesq ? (topTb.items.indexOf(campoPesq) + 1) : topTb.items.getCount();

                topTb.insert(idxInsert, { xtype: 'tbseparator', itemId: 'sepModoLiberacaoTop' });
                topTb.insert(idxInsert + 1, chkComp);
                topTb.insert(idxInsert + 2, progressoComp);
                topTb.insert(idxInsert + 3, btnMrpComp);

                if (topTb.updateLayout) topTb.updateLayout();
                else if (topTb.doLayout) topTb.doLayout();
            } catch(e) {
                console.warn('[ERP Optimizer] Erro ao injetar checkbox de Modo Liberação:', e);
            }
        } else {
            var isModoAtivo = (sessionStorage.getItem('MODO_LIBERACAO_OP') || localStorage.getItem('MODO_LIBERACAO_OP')) === 'true';
            if (chkExistente.getValue() !== isModoAtivo) {
                chkExistente.suspendEvents(false);
                chkExistente.setValue(isModoAtivo);
                chkExistente.resumeEvents();
            }

            var progressoExistente = topTb.down ? topTb.down('#lblProgressoChunksTop') : null;
            if (!progressoExistente && chkExistente) {
                try {
                    var progressoComp = Ext.create('Ext.Component', {
                        itemId: 'lblProgressoChunksTop',
                        cls: 'ag-progresso-toolbar',
                        hidden: true,
                        html: ''
                    });
                    var idxChk = topTb.items.indexOf(chkExistente);
                    topTb.insert(idxChk + 1, progressoComp);
                    if (topTb.updateLayout) topTb.updateLayout();
                } catch(e) {}
            }

            var btnMrpExistente = topTb.down ? topTb.down('#btnOpsBloqueadasMRP') : null;
            if (!btnMrpExistente && chkExistente) {
                try {
                    var mapaBloqAtual = obterOpsBloqueadasMRP();
                    var qtdBloqAtual = Object.keys(mapaBloqAtual).length;
                    var btnMrp = Ext.create('Ext.button.Button', {
                        itemId: 'btnOpsBloqueadasMRP',
                        text: 'MRP (' + qtdBloqAtual + ')',
                        tooltip: 'Operações com pendência de MRP ocultadas (clique para listar ou restaurar)',
                        cls: 'ag-btn-mrp',
                        margin: '0 16 0 8',
                        hidden: qtdBloqAtual === 0,
                        handler: function() {
                            abrirJanelaOpsBloqueadasMRP();
                        }
                    });
                    var progRef = topTb.down ? topTb.down('#lblProgressoChunksTop') : null;
                    var refIdx = progRef ? topTb.items.indexOf(progRef) : topTb.items.indexOf(chkExistente);
                    topTb.insert(refIdx + 1, btnMrp);
                    if (topTb.updateLayout) topTb.updateLayout();
                } catch(e) {}
            } else {
                atualizarBadgeOpsBloqueadasMRP();
            }
        }

        // B. Injeta o Botão de Finalizar Selecionadas em Lote
        if (!btnExistenteTop) {
            try {
                var fillExistente = topTb.down('#fillFinalizarTop');
                if (!fillExistente) {
                    topTb.add({ xtype: 'tbfill', itemId: 'fillFinalizarTop' });
                }
                topTb.add({
                    xtype: 'button',
                    itemId: 'btnFinalizarSelecionadasTop',
                    text: 'Finalizar Selecionadas (Lote)',
                    iconCls: 'finalizar',
                    tooltip: 'Finalizar ordens de produção marcadas com confirmação prévia',
                    cls: 'ag-btn-extjs',
                    handler: function() {
                        dispararFluxoFinalizacaoLote();
                    }
                });
                if (topTb.updateLayout) topTb.updateLayout();
                else if (topTb.doLayout) topTb.doLayout();
            } catch(e) {}
        }

        // C. Remove separadores e spacers duplicados na toolbar se existirem
        try {
            var sepsTop = topTb.query ? topTb.query('#sepModoLiberacaoTop') : [];
            if (sepsTop && sepsTop.length > 1) {
                for (var st = 1; st < sepsTop.length; st++) {
                    topTb.remove(sepsTop[st], true);
                }
            }
            var fillsTop = topTb.query ? topTb.query('#fillFinalizarTop') : [];
            if (fillsTop && fillsTop.length > 1) {
                for (var ft = 1; ft < fillsTop.length; ft++) {
                    topTb.remove(fillsTop[ft], true);
                }
            }
        } catch(e) {}
    }

    // 4. Otimiza renderização das colunas (Botão Finalizar e Apontamento leves em HTML/CSS)
    try {
        otimizarColunasGrid(grid);
    } catch(e) {}
}

// --------------------------------------------------------------------------
// 6.5. Automação da Sequência de Operações (Auto-preenchimento de Descrição e Foco)
// --------------------------------------------------------------------------

// Extrai o nome limpo do posto removendo o código numérico inicial (Ex: "25 - RECORTE" -> "RECORTE")
function extrairNomeDoPosto(texto) {
    if (!texto || typeof texto !== 'string') return '';
    var limpo = texto.trim();
    if (!limpo) return '';
    // Se for apenas número (ex: enquanto o usuário está apenas digitando "25"), não coloca na descrição
    if (/^\s*\d+\s*$/.test(limpo)) return '';
    // Formato padrão do ERP: "25 - RECORTE" ou "002 - FUNILARIA" ou "022 - CONFERENCIA E EMBALAGEM"
    var match = limpo.match(/^\s*[0-9a-zA-Z]+\s*[-–—]\s*(.+)$/);
    if (match && match[1]) {
        return match[1].trim();
    }
    return limpo;
}

// Obtém o nome/texto do Posto a partir do LookupDePostoDeTrabalho
function obterTextoDoPosto(lkPosto) {
    if (!lkPosto) return '';
    try {
        // 1. Tenta obter pelo model selecionado no lookup (DTODePostoDeTrabalho)
        if (lkPosto.model && typeof lkPosto.model.get === 'function') {
            var nomeModel = lkPosto.model.get('Nome');
            if (nomeModel && typeof nomeModel === 'string' && nomeModel.trim()) {
                return nomeModel.trim();
            }
            var idNomeModel = lkPosto.model.get('IDNome');
            if (idNomeModel && typeof idNomeModel === 'string' && idNomeModel.trim()) {
                return extrairNomeDoPosto(idNomeModel);
            }
        }
        // 2. Tenta obter pelo campoDePesquisa interno da Lookup
        var campoPesquisa = lkPosto.down ? lkPosto.down('[itemid=campoDePesquisa]') : null;
        if (campoPesquisa) {
            var val = (campoPesquisa.getValue && campoPesquisa.getValue()) || (campoPesquisa.getRawValue && campoPesquisa.getRawValue()) || '';
            if (!val && campoPesquisa.inputEl && campoPesquisa.inputEl.dom) {
                val = campoPesquisa.inputEl.dom.value || '';
            }
            if (val && typeof val === 'string' && val.trim()) {
                return extrairNomeDoPosto(val);
            }
        }
        // 3. Fallback no próprio componente lookup
        if (typeof lkPosto.getRawValue === 'function') {
            var raw = lkPosto.getRawValue();
            if (raw && typeof raw === 'string' && raw.trim()) {
                return extrairNomeDoPosto(raw);
            }
        }
        if (typeof lkPosto.getValue === 'function') {
            var v = lkPosto.getValue();
            if (v && typeof v === 'string' && v.trim()) {
                return extrairNomeDoPosto(v);
            }
        }
    } catch(e) {}
    return '';
}

// Aplica o nome na Descrição do formulário e valida o campo
function aplicarDescricaoNaOperacao(txtDescricao, nome) {
    if (!txtDescricao || !nome) return;
    try {
        if (typeof txtDescricao.setValue === 'function') {
            txtDescricao.setValue(nome);
        }
        txtDescricao.value = nome;
        if (txtDescricao.inputEl && txtDescricao.inputEl.dom) {
            txtDescricao.inputEl.dom.value = nome;
        }
        if (typeof txtDescricao.validate === 'function') {
            txtDescricao.validate();
        }
    } catch(e) {}
}

// Foca suavemente no campo de pesquisa do Posto ao abrir a janela
function focarCampoPosto(win, lkPosto) {
    if (!win || win.isDestroyed || !lkPosto || win._agPostoFocado) return;
    win._agPostoFocado = true;

    var campoPesquisa = lkPosto.down ? (
        lkPosto.down('[itemid=campoDePesquisa]') || 
        lkPosto.down('campoDePesquisa')
    ) : null;

    try {
        win.defaultFocus = campoPesquisa || lkPosto;
    } catch(e) {}

    setTimeout(function() {
        if (!win || win.isDestroyed) return;
        try {
            var campo = lkPosto.down ? (
                lkPosto.down('[itemid=campoDePesquisa]') || 
                lkPosto.down('campoDePesquisa')
            ) : null;

            if (campo) {
                if (typeof campo.focus === 'function') {
                    campo.focus(false, 10);
                }
                if (campo.inputEl && campo.inputEl.dom) {
                    campo.inputEl.dom.focus();
                }
            } else if (typeof lkPosto.focus === 'function') {
                lkPosto.focus(false, 10);
            }
        } catch(e) {}
    }, 40);
}

// Configura a sincronização automática entre Posto e Descrição em uma janela de "Nova Operação"
function configurarJanelaNovaOperacao(win) {
    if (!win || win.isDestroyed || win._agAutoDescricaoConfigurada) return;

    var lkPosto = win.down ? (
        win.down('[itemid=lkPostoTrabalho]') || 
        win.down('[itemid=lkPostoTrabalhoDoc]') || 
        win.down('LookupDePostoDeTrabalho') ||
        win.down('[name=postoTrabalho]')
    ) : null;

    var txtDescricao = win.down ? (
        win.down('[itemid=txtDescricao]') || 
        win.down('[itemid=txtDescricaoDoc]') || 
        win.down('textfieldGMF[name=Descricao]') ||
        win.down('[name=Descricao]')
    ) : null;

    if (!lkPosto || !txtDescricao) return;

    win._agAutoDescricaoConfigurada = true;

    // Foco inicial suave no campo Posto
    focarCampoPosto(win, lkPosto);

    var ultimoValorPosto = '';

    function sincronizar() {
        if (!win || win.isDestroyed) return;
        var nomePosto = obterTextoDoPosto(lkPosto);
        if (nomePosto && nomePosto !== ultimoValorPosto) {
            ultimoValorPosto = nomePosto;
            aplicarDescricaoNaOperacao(txtDescricao, nomePosto);
        }
    }

    // 1. Evento nativo do Lookup ao selecionar um registro (via modal ou autocompletado nativo do ERP)
    lkPosto.on('RegistroSelecionado', function(lk, record) {
        var nome = '';
        if (record && typeof record.get === 'function') {
            nome = record.get('Nome') || extrairNomeDoPosto(record.get('IDNome'));
        }
        if (!nome) {
            nome = obterTextoDoPosto(lkPosto);
        }
        if (nome) {
            ultimoValorPosto = nome;
            aplicarDescricaoNaOperacao(txtDescricao, nome);
        }
    });

    // 2. Evento change no Lookup
    lkPosto.on('change', sincronizar);

    // 3. Ouvintes no campo interno de texto (campoDePesquisa) usando o autocomplete nativo do ERP
    var campoPesquisa = lkPosto.down ? lkPosto.down('[itemid=campoDePesquisa]') : null;
    if (campoPesquisa) {
        campoPesquisa.on('change', sincronizar);
        campoPesquisa.on('blur', sincronizar);

        // Garante que tanto TAB quanto ENTER acionem a busca nativa da lookup do ERP
        campoPesquisa.on('specialkey', function(cmp, ev) {
            var k = ev && typeof ev.getKey === 'function' ? ev.getKey() : 0;
            var isTab = (k === 9 || (window.Ext && k === window.Ext.EventObject.TAB));
            var isEnter = (k === 13 || (window.Ext && k === window.Ext.EventObject.ENTER));

            if (isTab || isEnter) {
                var txtId = lkPosto.down ? lkPosto.down('[itemid=txtLookupId]') : null;
                var val = (cmp.getValue && cmp.getValue()) || '';
                // Se o usuário digitou algo e ainda não está com registro selecionado, aciona a busca nativa
                if (val && (!txtId || !txtId.getValue())) {
                    if (typeof cmp.onTrigger2Click === 'function') {
                        cmp.onTrigger2Click();
                    }
                }
            }
        });
    }

    // 4. Ouvinte no campo hidden com o ID da lookup
    var txtLookupId = lkPosto.down ? lkPosto.down('[itemid=txtLookupId]') : null;
    if (txtLookupId) {
        txtLookupId.on('change', sincronizar);
    }

    // 5. Polling ultra-leve (150ms) enquanto a janela estiver aberta para capturar retornos assíncronos
    var intervalId = setInterval(function() {
        if (!win || win.isDestroyed || (typeof win.isVisible === 'function' && !win.isVisible())) {
            clearInterval(intervalId);
            return;
        }
        sincronizar();
    }, 150);

    win.on('destroy', function() { 
        clearInterval(intervalId); 
    });
    win.on('close', function() { 
        clearInterval(intervalId); 
    });

    // Executa imediatamente se já houver valor
    sincronizar();
    configurarAutoDependenciaNovaOperacao(win, lkPosto);
}

// --------------------------------------------------------------------------
// 6.4.1 Dependencias de Sequencia de Operacoes (Correcao e Auto-vinculo 022/023)
// --------------------------------------------------------------------------

function parsearDependenciasOperacao(texto) {
    if (texto === null || texto === undefined) return [];
    var bruto = String(texto).trim();
    if (!bruto) return [];
    var partes = bruto.split(/[,;\s]+/);
    var visto = {};
    var resultado = [];
    for (var i = 0; i < partes.length; i++) {
        var item = partes[i].trim();
        if (!item) continue;
        var lower = item.toLowerCase();
        if (lower === 'null' || lower === 'undefined') continue;
        if (!visto[item]) {
            visto[item] = true;
            resultado.push(item);
        }
    }
    return resultado;
}

function serializarDependenciasOperacao(lista) {
    var limpa = Array.isArray(lista)
        ? parsearDependenciasOperacao(lista.join(','))
        : parsearDependenciasOperacao(lista);
    return limpa.length > 0 ? (limpa.join(',') + ',') : '';
}

function adicionarDependenciaOperacao(atualStr, codigo) {
    var lista = parsearDependenciasOperacao(atualStr);
    if (codigo === null || codigo === undefined) {
        return serializarDependenciasOperacao(lista);
    }
    var cod = String(codigo).trim();
    if (!cod || cod.toLowerCase() === 'null' || cod.toLowerCase() === 'undefined') {
        return serializarDependenciasOperacao(lista);
    }
    if (lista.indexOf(cod) === -1) {
        lista.push(cod);
    }
    return serializarDependenciasOperacao(lista);
}

function removerDependenciaOperacao(atualStr, codigo) {
    var lista = parsearDependenciasOperacao(atualStr);
    var alvo = (codigo === null || codigo === undefined) ? '' : String(codigo).trim();
    if (!alvo) return serializarDependenciasOperacao(lista);
    var filtrada = lista.filter(function(item) {
        return item !== alvo;
    });
    return serializarDependenciasOperacao(filtrada);
}

function removerDependenciasOrfasOperacao(atualStr, codigosValidosMap) {
    var lista = parsearDependenciasOperacao(atualStr);
    var mapa = codigosValidosMap || {};
    var filtrada = lista.filter(function(item) {
        return Boolean(mapa[item]);
    });
    return serializarDependenciasOperacao(filtrada);
}

function extrairCodigoPostoOperacao(valorOuOp) {
    var raw = '';
    if (valorOuOp && typeof valorOuOp === 'object') {
        raw = valorOuOp.CodigoPostoDeTrabalho || valorOuOp.IDNomePostoDeTrabalho || valorOuOp.NomePostoDeTrabalho || '';
    } else if (valorOuOp !== null && valorOuOp !== undefined) {
        raw = String(valorOuOp);
    }
    var limpo = String(raw || '').trim();
    if (!limpo) return '';
    var match = limpo.match(/^\s*0*(\d+)\b/);
    if (!match) return '';
    var digits = match[1];
    while (digits.length < 3) {
        digits = '0' + digits;
    }
    return digits;
}

function extrairCodigoPostoDeLookup(lkPosto) {
    if (!lkPosto) return '';
    try {
        if (lkPosto.model && typeof lkPosto.model.get === 'function') {
            var codModel = extrairCodigoPostoOperacao(lkPosto.model.get('ID'));
            if (codModel) return codModel;
            var codIdNome = extrairCodigoPostoOperacao(lkPosto.model.get('IDNome'));
            if (codIdNome) return codIdNome;
        }
        if (typeof lkPosto.getValue === 'function') {
            var codVal = extrairCodigoPostoOperacao(lkPosto.getValue());
            if (codVal) return codVal;
        }
        if (typeof lkPosto.getRawValue === 'function') {
            var codRaw = extrairCodigoPostoOperacao(lkPosto.getRawValue());
            if (codRaw) return codRaw;
        }
        var campoPesquisa = lkPosto.down ? lkPosto.down('[itemid=campoDePesquisa]') : null;
        if (campoPesquisa) {
            var txtVal = (campoPesquisa.getValue && campoPesquisa.getValue()) ||
                (campoPesquisa.getRawValue && campoPesquisa.getRawValue()) ||
                (campoPesquisa.inputEl && campoPesquisa.inputEl.dom && campoPesquisa.inputEl.dom.value) ||
                '';
            var codCampo = extrairCodigoPostoOperacao(txtVal);
            if (codCampo) return codCampo;
        }
    } catch (e) {}
    return '';
}

function calcularDependenciaAutomaticaOperacao(novaOp, operacoesExistentes, codigoPostoOverride) {
    var codPosto = codigoPostoOverride
        ? extrairCodigoPostoOperacao(codigoPostoOverride)
        : extrairCodigoPostoOperacao(novaOp);
    if (codPosto !== '022' && codPosto !== '023') return null;

    var codNova = '';
    if (novaOp && typeof novaOp === 'object') {
        codNova = String(novaOp.CodigoDaOperacaoInterno || novaOp.CodigoDaOperacao || '').trim();
    }

    var cabecalhos = (operacoesExistentes || []).filter(function(op) {
        if (!op) return false;
        if (!(op.EhCabecalho === true || op.EhCabecalho == 1)) return false;
        if (op.Status == 2) return false;
        var codOp = String(op.CodigoDaOperacaoInterno || op.CodigoDaOperacao || '').trim();
        if (!codOp) return false;
        if (codNova && codOp === codNova) return false;
        return true;
    }).slice();

    if (cabecalhos.length === 0) return '';

    cabecalhos.sort(function(a, b) {
        var nA = parseInt(String(a.CodigoDaOperacaoInterno || a.CodigoDaOperacao || '0'), 10) || 0;
        var nB = parseInt(String(b.CodigoDaOperacaoInterno || b.CodigoDaOperacao || '0'), 10) || 0;
        return nA - nB;
    });

    function obterPrimeiroItem(lista) {
        for (var i = 0; i < lista.length; i++) {
            var cp = extrairCodigoPostoOperacao(lista[i]);
            if (cp !== '022' && cp !== '023') {
                return lista[i];
            }
        }
        return null;
    }

    if (codPosto === '022') {
        var primeiro = obterPrimeiroItem(cabecalhos);
        if (!primeiro) return '';
        var codPrimeiro = String(primeiro.CodigoDaOperacaoInterno || primeiro.CodigoDaOperacao || '').trim();
        if (!codPrimeiro || (codNova && codPrimeiro === codNova)) return '';
        return serializarDependenciasOperacao([codPrimeiro]);
    }

    // codPosto === '023': depende do ultimo setor 022 ativo; se nao existir, segue a mesma regra do 022
    var ops022 = cabecalhos.filter(function(op) {
        return extrairCodigoPostoOperacao(op) === '022';
    });
    var alvo = ops022.length > 0 ? ops022[ops022.length - 1] : obterPrimeiroItem(cabecalhos);
    if (!alvo) return '';
    var codAlvo = String(alvo.CodigoDaOperacaoInterno || alvo.CodigoDaOperacao || '').trim();
    if (!codAlvo || (codNova && codAlvo === codNova)) return '';
    return serializarDependenciasOperacao([codAlvo]);
}

function corrigirDependenciasSequenciaOperacoes(operacoes) {
    var lista = Array.isArray(operacoes) ? operacoes : [];
    var alteradas = [];

    lista.forEach(function(op) {
        if (!op) return;
        if (!(op.EhCabecalho === true || op.EhCabecalho == 1)) return;
        if (op.Status == 2) return;

        var codOp = String(op.CodigoDaOperacaoInterno || op.CodigoDaOperacao || '').trim();
        var codPosto = extrairCodigoPostoOperacao(op);
        var valorAtual = (op.OperacoesAnteriores === null || op.OperacoesAnteriores === undefined)
            ? ''
            : String(op.OperacoesAnteriores);
        var novoValor = '';

        if (codPosto === '022' || codPosto === '023') {
            var depAuto = calcularDependenciaAutomaticaOperacao(op, lista);
            novoValor = depAuto === null ? '' : depAuto;
        } else {
            // Mantem apenas as duas dependencias principais (022 e 023); limpa os demais setores ativos
            novoValor = '';
        }

        if (novoValor !== valorAtual) {
            op.OperacoesAnteriores = novoValor;
            alteradas.push({
                codigo: codOp,
                posto: codPosto,
                antes: valorAtual,
                depois: novoValor
            });
        }
    });

    return {
        alteradas: alteradas,
        totalAlteradas: alteradas.length
    };
}

function removerOperacoesInativasDaSequencia(operacoes, codigosInativosOrigem) {
    var lista = Array.isArray(operacoes) ? operacoes : [];
    var codigosInativosSet = {};

    if (Array.isArray(codigosInativosOrigem)) {
        codigosInativosOrigem.forEach(function(c) {
            var limpo = (c === null || c === undefined) ? '' : String(c).trim();
            if (limpo) codigosInativosSet[limpo] = true;
        });
    } else if (codigosInativosOrigem && typeof codigosInativosOrigem === 'object') {
        Object.keys(codigosInativosOrigem).forEach(function(k) {
            if (codigosInativosOrigem[k]) {
                var limpo = String(k).trim();
                if (limpo) codigosInativosSet[limpo] = true;
            }
        });
    }

    lista.forEach(function(op) {
        if (!op) return;
        if ((op.EhCabecalho === true || op.EhCabecalho == 1) && op.Status == 2) {
            var codInat = String(op.CodigoDaOperacaoInterno || op.CodigoDaOperacao || '').trim();
            if (codInat) codigosInativosSet[codInat] = true;
        }
    });

    var filtradas = [];
    var cabecalhosRemovidos = 0;
    var linhasRemovidas = 0;

    lista.forEach(function(op) {
        if (!op) return;
        var codOp = String(op.CodigoDaOperacaoInterno || op.CodigoDaOperacao || '').trim();
        var ehInativa = (op.Status == 2) || Boolean(codOp && codigosInativosSet[codOp]);
        if (ehInativa) {
            linhasRemovidas++;
            if (op.EhCabecalho === true || op.EhCabecalho == 1) {
                cabecalhosRemovidos++;
            }
            return;
        }
        filtradas.push(op);
    });

    filtradas.forEach(function(op) {
        if (!(op.EhCabecalho === true || op.EhCabecalho == 1)) return;
        var atualRaw = (op.OperacoesAnteriores === null || op.OperacoesAnteriores === undefined)
            ? ''
            : String(op.OperacoesAnteriores);
        var depsOrig = parsearDependenciasOperacao(atualRaw);
        var foiAfetada = depsOrig.some(function(d) { return Boolean(codigosInativosSet[d]); });
        var depsLimpas = depsOrig.filter(function(d) { return !codigosInativosSet[d]; });
        var novaDep = serializarDependenciasOperacao(depsLimpas);

        var codPosto = extrairCodigoPostoOperacao(op);
        if ((codPosto === '022' || codPosto === '023') && (foiAfetada || !novaDep)) {
            var recalc = calcularDependenciaAutomaticaOperacao(op, filtradas);
            if (recalc !== null) novaDep = recalc;
        }

        if (foiAfetada || novaDep !== atualRaw) {
            op.OperacoesAnteriores = novaDep;
        }
    });

    return {
        operacoes: filtradas,
        cabecalhosRemovidos: cabecalhosRemovidos,
        linhasRemovidas: linhasRemovidas,
        codigosRemovidos: Object.keys(codigosInativosSet)
    };
}

var AG_SEQ_OCULTAR_INATIVOS_KEY = 'SEQ_OPS_OCULTAR_INATIVOS';

function obterPreferenciaOcultarInativosSequencia() {
    try {
        return localStorage.getItem(AG_SEQ_OCULTAR_INATIVOS_KEY) === 'true';
    } catch (e) {}
    return false;
}

function salvarPreferenciaOcultarInativosSequencia(ativo) {
    try {
        localStorage.setItem(AG_SEQ_OCULTAR_INATIVOS_KEY, ativo ? 'true' : 'false');
    } catch (e) {}
}

function obterNumeroCodigoOperacao(op) {
    if (!op) return 0;
    return parseInt(String(op.CodigoDaOperacaoInterno || op.CodigoDaOperacao || '0'), 10) || 0;
}

var AG_SETORES_PADRAO_SEQUENCIA = {
    '025': { ordem: 1, nomePadrao: 'RECORTE' },
    '001': { ordem: 2, nomePadrao: 'SERRALHERIA' },
    '002': { ordem: 3, nomePadrao: 'FUNILARIA' },
    '027': { ordem: 4, nomePadrao: 'PREPARACAO E PINTURA' },
    '009': { ordem: 5, nomePadrao: 'MARCENARIA' },
    '016': { ordem: 6, nomePadrao: 'ACRILICO' },
    '026': { ordem: 7, nomePadrao: 'IMPRESSAO' },
    '020': { ordem: 8, nomePadrao: 'ELETRICA' },
    '021': { ordem: 9, nomePadrao: 'REVESTIMENTO ACM' },
    '017': { ordem: 10, nomePadrao: 'PELICULA' },
    '022': { ordem: 11, nomePadrao: 'CONFERENCIA E EMBALAGEM' },
    '023': { ordem: 12, nomePadrao: 'EXPEDIÇAO' }
};

var AG_SETORES_IGNORADOS_SEQUENCIA = {
    '028': true
};

function obterNomeExatoPostoOperacao(op) {
    if (!op || typeof op !== 'object') return '';
    var nomeDireto = (op.NomePostoDeTrabalho !== null && op.NomePostoDeTrabalho !== undefined)
        ? String(op.NomePostoDeTrabalho).trim()
        : '';
    if (nomeDireto) return nomeDireto;

    if (op.IDNomePostoDeTrabalho) {
        var nomeExtraido = extrairNomeDoPosto(String(op.IDNomePostoDeTrabalho));
        if (nomeExtraido) return nomeExtraido;
    }

    var cp = extrairCodigoPostoOperacao(op);
    if (cp && AG_SETORES_PADRAO_SEQUENCIA[cp]) {
        return AG_SETORES_PADRAO_SEQUENCIA[cp].nomePadrao;
    }

    return (op.Descricao !== null && op.Descricao !== undefined) ? String(op.Descricao).trim() : '';
}

function ehDescricaoExataPosto(op) {
    if (!op || typeof op !== 'object') return false;
    var descAtual = (op.Descricao !== null && op.Descricao !== undefined) ? String(op.Descricao).trim() : '';
    var nomeExato = obterNomeExatoPostoOperacao(op);
    if (!nomeExato) return true;
    return descAtual === nomeExato;
}

function mapearCodigosComMateriaisSequencia(operacoes) {
    var mapa = {};
    (operacoes || []).forEach(function(row) {
        if (!row) return;
        if (row.EhCabecalho === true || row.EhCabecalho == 1) return;
        var cod = String(obterValorNaoVazio(row.CodigoDaOperacaoInterno, row.CodigoDaOperacao, '')).trim();
        if (cod) mapa[cod] = true;
    });
    return mapa;
}

function analisarReordenacaoFinalSequencia(operacoes) {
    var lista = Array.isArray(operacoes) ? operacoes : [];
    var codigosComMateriais = mapearCodigosComMateriaisSequencia(lista);

    var ativos = lista.filter(function(op) {
        if (!op) return false;
        if (!(op.EhCabecalho === true || op.EhCabecalho == 1)) return false;
        return op.Status != 2;
    }).slice();

    ativos.sort(function(a, b) {
        return obterNumeroCodigoOperacao(a) - obterNumeroCodigoOperacao(b);
    });

    var motivos = {
        foraPadrao: [],
        duplicadas: [],
        nomeForaPadrao: [],
        comMateriais: [],
        foraDeOrdem: []
    };
    var paraInativar = [];
    var paraInativarSet = {};
    var mantidasPorPosto = {};
    var recriarPorPosto = {};
    var gruposPorPosto = {};

    function marcarInativacao(op, bucket) {
        if (!op) return;
        var cod = String(obterValorNaoVazio(op.CodigoDaOperacaoInterno, op.CodigoDaOperacao, '')).trim();
        var chave = cod || String(op.ID || '');
        if (chave && paraInativarSet[chave]) return;
        if (chave) paraInativarSet[chave] = true;
        paraInativar.push(op);
        if (bucket && Array.isArray(motivos[bucket])) {
            motivos[bucket].push(op);
        }
    }

    // 1. Classifica setores ativos (ignora 028, marca fora do padrao, agrupa os 12 padroes)
    ativos.forEach(function(op) {
        var cp = extrairCodigoPostoOperacao(op);
        if (AG_SETORES_IGNORADOS_SEQUENCIA[cp]) return;
        if (!AG_SETORES_PADRAO_SEQUENCIA[cp]) {
            marcarInativacao(op, 'foraPadrao');
            return;
        }
        if (!gruposPorPosto[cp]) gruposPorPosto[cp] = [];
        gruposPorPosto[cp].push(op);
    });

    // 2. Deduplica e valida descricao exata + ausencia de vinculo de materiais
    Object.keys(gruposPorPosto).forEach(function(cp) {
        var grupo = gruposPorPosto[cp];
        var limpas = [];
        var sujas = [];

        grupo.forEach(function(op) {
            var cod = String(obterValorNaoVazio(op.CodigoDaOperacaoInterno, op.CodigoDaOperacao, '')).trim();
            var temMat = Boolean(cod && codigosComMateriais[cod]);
            var nomeOk = ehDescricaoExataPosto(op);
            if (!temMat && nomeOk) {
                limpas.push(op);
            } else {
                sujas.push({ op: op, temMat: temMat });
            }
        });

        if (limpas.length >= 1) {
            mantidasPorPosto[cp] = limpas[0];
            for (var i = 1; i < limpas.length; i++) {
                marcarInativacao(limpas[i], 'duplicadas');
            }
            sujas.forEach(function(item) {
                marcarInativacao(item.op, item.temMat ? 'comMateriais' : 'nomeForaPadrao');
            });
        } else {
            sujas.forEach(function(item, idx) {
                if (idx === 0) {
                    marcarInativacao(item.op, item.temMat ? 'comMateriais' : 'nomeForaPadrao');
                } else {
                    marcarInativacao(item.op, 'duplicadas');
                }
            });
            recriarPorPosto[cp] = grupo[grupo.length - 1];
        }
    });

    // 3. Garante que 022 e 023 fiquem sempre no final da sequencia (e 023 depois de 022)
    var vaiCriarNaoFinal = Object.keys(recriarPorPosto).some(function(k) {
        return k !== '022' && k !== '023';
    });
    var maxNaoFinalMantido = 0;
    Object.keys(mantidasPorPosto).forEach(function(k) {
        if (k === '022' || k === '023') return;
        var num = obterNumeroCodigoOperacao(mantidasPorPosto[k]);
        if (num > maxNaoFinalMantido) maxNaoFinalMantido = num;
    });

    var mantida022 = mantidasPorPosto['022'];
    if (mantida022 && (vaiCriarNaoFinal || obterNumeroCodigoOperacao(mantida022) < maxNaoFinalMantido)) {
        marcarInativacao(mantida022, 'foraDeOrdem');
        delete mantidasPorPosto['022'];
        recriarPorPosto['022'] = mantida022;
    }

    var mantida023 = mantidasPorPosto['023'];
    var cod022Mantido = mantidasPorPosto['022'] ? obterNumeroCodigoOperacao(mantidasPorPosto['022']) : 0;
    if (mantida023 && (
        vaiCriarNaoFinal ||
        Boolean(recriarPorPosto['022']) ||
        obterNumeroCodigoOperacao(mantida023) < maxNaoFinalMantido ||
        (cod022Mantido > 0 && obterNumeroCodigoOperacao(mantida023) < cod022Mantido)
    )) {
        marcarInativacao(mantida023, 'foraDeOrdem');
        delete mantidasPorPosto['023'];
        recriarPorPosto['023'] = mantida023;
    }

    var postosRecriar = Object.keys(recriarPorPosto).sort(function(a, b) {
        var oA = (AG_SETORES_PADRAO_SEQUENCIA[a] && AG_SETORES_PADRAO_SEQUENCIA[a].ordem) || 999;
        var oB = (AG_SETORES_PADRAO_SEQUENCIA[b] && AG_SETORES_PADRAO_SEQUENCIA[b].ordem) || 999;
        return oA - oB;
    });
    var templatesParaRecriar = postosRecriar.map(function(cp) { return recriarPorPosto[cp]; });

    return {
        precisaReordenar: paraInativar.length > 0,
        paraInativar: paraInativar,
        templatesParaRecriar: templatesParaRecriar,
        motivos: motivos
    };
}

function obterValorNaoVazio(a, b, fallback) {
    if (a !== undefined && a !== null && String(a).trim() !== '') return a;
    if (b !== undefined && b !== null && String(b).trim() !== '') return b;
    return fallback;
}

function limparDependenciasAntesDeInativar(operacoes, opsParaInativar) {
    var lista = Array.isArray(operacoes) ? operacoes : [];
    var codigosSet = {};
    (opsParaInativar || []).forEach(function(op) {
        if (!op) return;
        var c = String(obterValorNaoVazio(op.CodigoDaOperacaoInterno, op.CodigoDaOperacao, '')).trim();
        if (c) codigosSet[c] = true;
    });

    var alterou = false;
    lista.forEach(function(op) {
        if (!op || !(op.EhCabecalho === true || op.EhCabecalho == 1)) return;
        if (op.Status == 2) return;
        var codOp = String(obterValorNaoVazio(op.CodigoDaOperacaoInterno, op.CodigoDaOperacao, '')).trim();
        var atual = (op.OperacoesAnteriores === null || op.OperacoesAnteriores === undefined)
            ? ''
            : String(op.OperacoesAnteriores);
        if (!atual.trim()) return;

        if (codOp && codigosSet[codOp]) {
            op.OperacoesAnteriores = '';
            alterou = true;
            return;
        }

        var deps = parsearDependenciasOperacao(atual);
        var temRef = deps.some(function(d) { return Boolean(codigosSet[d]); });
        if (temRef) {
            var filtradas = deps.filter(function(d) { return !codigosSet[d]; });
            op.OperacoesAnteriores = serializarDependenciasOperacao(filtradas);
            alterou = true;
        }
    });

    return { alterou: alterou };
}

function obterModelOperacoesPorGrid(grid) {
    if (!grid) return null;
    var curr = grid;
    for (var step = 0; step < 8 && curr; step++) {
        if (curr.config && curr.config.model) {
            return curr.config.model;
        }
        curr = typeof curr.up === 'function' ? curr.up() : null;
    }
    return null;
}

function prepararSalvamentoDuasEtapasSequencia(operacoes) {
    var lista = Array.isArray(operacoes) ? operacoes : [];
    var novosCodigosSet = {};
    var temNova = false;

    lista.forEach(function(op) {
        if (!op || !(op.EhCabecalho === true || op.EhCabecalho == 1) || op.Status == 2) return;
        if (op._agNovaNaoSalva) {
            var cod = String(obterValorNaoVazio(op.CodigoDaOperacaoInterno, op.CodigoDaOperacao, '')).trim();
            if (cod) {
                novosCodigosSet[cod] = true;
                temNova = true;
            }
        }
    });

    if (!temNova) {
        return { precisaDuasEtapas: false, backup: [] };
    }

    var backup = [];
    lista.forEach(function(op) {
        if (!op || !(op.EhCabecalho === true || op.EhCabecalho == 1) || op.Status == 2) return;
        var codOp = String(obterValorNaoVazio(op.CodigoDaOperacaoInterno, op.CodigoDaOperacao, '')).trim();
        var atual = (op.OperacoesAnteriores === null || op.OperacoesAnteriores === undefined)
            ? ''
            : String(op.OperacoesAnteriores);
        if (!atual.trim()) return;

        if (codOp && novosCodigosSet[codOp]) {
            backup.push({ op: op, antes: atual });
            op.OperacoesAnteriores = '';
            return;
        }

        var deps = parsearDependenciasOperacao(atual);
        var refsNova = deps.some(function(d) { return Boolean(novosCodigosSet[d]); });
        if (refsNova) {
            backup.push({ op: op, antes: atual });
            var filtradas = deps.filter(function(d) { return !novosCodigosSet[d]; });
            op.OperacoesAnteriores = serializarDependenciasOperacao(filtradas);
        }
    });

    if (backup.length === 0) {
        return { precisaDuasEtapas: false, backup: [] };
    }

    return { precisaDuasEtapas: true, backup: backup };
}

function restaurarDependenciasDuasEtapasSequencia(operacoes, backup) {
    (backup || []).forEach(function(item) {
        if (item && item.op) {
            item.op.OperacoesAnteriores = item.antes;
        }
    });
    (operacoes || []).forEach(function(op) {
        if (op && op._agNovaNaoSalva) {
            delete op._agNovaNaoSalva;
        }
    });
}

function salvarModeloSequenciaOperacoes(modelObj, ops, grid, onSuccess, onFailure) {
    if (!modelObj || typeof modelObj.save !== 'function') {
        if (typeof onFailure === 'function') onFailure('Modelo indisponivel para salvamento.');
        return;
    }

    var listaOps = Array.isArray(ops) ? ops : (modelObj.data && Array.isArray(modelObj.data.Operacoes) ? modelObj.data.Operacoes : []);
    listaOps.forEach(function(op) {
        if (!op) return;
        op.CodigoDaOperacao = obterValorNaoVazio(op.CodigoDaOperacaoInterno, op.CodigoDaOperacao, '');
    });

    try {
        var form = (grid && typeof grid.up === 'function') ? grid.up('form') : null;
        if (form && typeof form.getForm === 'function' && form.getForm() && typeof form.getForm().updateRecord === 'function') {
            form.getForm().updateRecord(modelObj);
        }
    } catch (e) {}

    if (modelObj.data) {
        modelObj.data.Operacoes = listaOps;
    }
    if (typeof modelObj.Operacoes === 'function') {
        try {
            var assoc = modelObj.Operacoes();
            if (assoc && typeof assoc.loadData === 'function') {
                assoc.loadData(listaOps);
            }
        } catch (e) {}
    }

    modelObj.save({
        timeout: 600000,
        success: function() {
            if (modelObj.data) {
                modelObj.data.Operacoes = listaOps;
            }
            listaOps.forEach(function(op) {
                if (op && op._agNovaNaoSalva) {
                    delete op._agNovaNaoSalva;
                }
            });
            var ehPorDocSave = Boolean(
                (modelObj.$className && String(modelObj.$className).indexOf('PorDocumento') !== -1) ||
                (modelObj.data && Number(modelObj.data.IDDoDocumento) > 0)
            );
            if (modelObj.data && modelObj.data.ID !== undefined && modelObj.data.ID !== null && String(modelObj.data.ID).trim() !== '') {
                atualizarCacheOperacoesAtivasPorItem(modelObj.data.ID, listaOps, ehPorDocSave, modelObj.data);
            } else if (modelObj.data && modelObj.data.IdDoProduto !== undefined && modelObj.data.IdDoProduto !== null && String(modelObj.data.IdDoProduto).trim() !== '') {
                invalidarCacheOperacoesAtivasPorProduto(
                    modelObj.data.IdDoProduto,
                    modelObj.data.IdDaReferencia,
                    modelObj.data.OpcaoPcp,
                    modelObj.data.IDDoDocumento
                );
            }
            if (typeof onSuccess === 'function') onSuccess();
        },
        failure: function(rec, saveOp) {
            var detalhes = '';
            try {
                var resp = saveOp && saveOp.response;
                if (resp && resp.status) detalhes += ' (HTTP ' + resp.status + ')';
                if (resp && resp.responseText) {
                    var parsed = (window.Ext && window.Ext.decode) ? window.Ext.decode(resp.responseText) : JSON.parse(resp.responseText);
                    var msgSrv = parsed && (parsed.message || parsed.Message);
                    if (msgSrv) detalhes += ': ' + msgSrv;
                }
            } catch (e) {}
            if (typeof onFailure === 'function') {
                onFailure('Falha ao salvar sequencia de operacoes' + detalhes + '.');
            }
        }
    });
}

function aplicarReordenacaoFinalSequencia(operacoes, plano, modelData, opcoes) {
    var opts = opcoes || {};
    var deveAplicarDeps = opts.aplicarDependencias !== false;
    var lista = Array.isArray(operacoes) ? operacoes : [];
    var pl = plano || analisarReordenacaoFinalSequencia(lista);
    var md = modelData || {};

    var maxCodigo = 10000;
    lista.forEach(function(op) {
        var n = obterNumeroCodigoOperacao(op);
        if (n > maxCodigo) maxCodigo = n;
    });

    var removerNaoSalvosMap = {};
    (pl.paraInativar || []).forEach(function(op) {
        if (!op) return;
        var codPersistido = (op.CodigoDaOperacao !== null && op.CodigoDaOperacao !== undefined)
            ? String(op.CodigoDaOperacao).trim()
            : '';
        if (!codPersistido) {
            var codInt = String(op.CodigoDaOperacaoInterno || '').trim();
            if (codInt) removerNaoSalvosMap[codInt] = true;
        } else {
            op.Status = 2;
        }
    });

    // Preserva copia dos filhos antes de remover cabecalhos nao salvos
    var filhosPorCodigo = {};
    lista.forEach(function(op) {
        if (!op || (op.EhCabecalho === true || op.EhCabecalho == 1)) return;
        var codPai = String(op.CodigoDaOperacaoInterno || op.CodigoDaOperacao || '').trim();
        if (!codPai) return;
        if (!filhosPorCodigo[codPai]) filhosPorCodigo[codPai] = [];
        filhosPorCodigo[codPai].push(op);
    });

    for (var ri = lista.length - 1; ri >= 0; ri--) {
        var item = lista[ri];
        if (!item) continue;
        var codItem = String(item.CodigoDaOperacaoInterno || item.CodigoDaOperacao || '').trim();
        if (codItem && removerNaoSalvosMap[codItem]) {
            lista.splice(ri, 1);
        }
    }

    var criadas = [];
    (pl.templatesParaRecriar || []).forEach(function(tpl) {
        if (!tpl) return;
        maxCodigo += 1;
        var novoCod = String(maxCodigo);
        var oldCod = String(tpl.CodigoDaOperacaoInterno || tpl.CodigoDaOperacao || '').trim();

        var opcaoPcp = obterValorNaoVazio(tpl.OpcaoPcp, md.OpcaoPcp, '0');
        var idProd = obterValorNaoVazio(tpl.IdDoProduto, md.IdDoProduto, '');
        var idRef = obterValorNaoVazio(tpl.IdDaReferencia, md.IdDaReferencia, '');
        var idNomeProd = obterValorNaoVazio(tpl.IDNomeProduto, md.IDNomeProduto, '');
        var idItemRef = obterValorNaoVazio(tpl.IDDoItemEReferencia, md.IDDoItemEReferencia, (idProd ? (idProd + '.' + idRef) : ''));
        var desc = obterNomeExatoPostoOperacao(tpl);

        var baseDto = {
            ID: '',
            IdDoProduto: '',
            IdDaReferencia: '',
            NomeProduto: '',
            IDNomeProduto: '',
            CodigoDaOperacao: undefined,
            Descricao: '',
            CodigoPostoDeTrabalho: '',
            NomePostoDeTrabalho: '',
            IDNomePostoDeTrabalho: '',
            ValorCusto: 0,
            EhCabecalho: true,
            Sequencia: null,
            Observacao: '',
            OpcaoPcp: '',
            CodigoDaOperacaoInterno: '',
            OperacoesAnteriores: '',
            QuantidadeComposicao: null,
            Status: 1
        };
        if (window.Ext && typeof window.Ext.create === 'function') {
            try {
                var dtoInst = window.Ext.create('GMF.model.DTO.Estoque.DTODeOperacoesPorProduto');
                if (dtoInst && dtoInst.data) {
                    baseDto = Object.assign(baseDto, dtoInst.data);
                }
            } catch (e) {}
        }

        var novaOp = Object.assign({}, baseDto, {
            ID: opcaoPcp + '|' + idProd + '|' + idRef + '|' + novoCod + '|' + desc,
            OpcaoPcp: opcaoPcp,
            IdDoProduto: idProd,
            IdDaReferencia: idRef,
            IDNomeProduto: idNomeProd,
            IDDoItemEReferencia: idItemRef,
            CodigoDaOperacaoInterno: novoCod,
            CodigoDaOperacao: undefined,
            Descricao: desc,
            CodigoPostoDeTrabalho: tpl.CodigoPostoDeTrabalho || '',
            NomePostoDeTrabalho: tpl.NomePostoDeTrabalho || desc,
            IDNomePostoDeTrabalho: tpl.IDNomePostoDeTrabalho || tpl.CodigoPostoDeTrabalho || '',
            ValorCusto: 0,
            EhCabecalho: true,
            Status: 1,
            OperacoesAnteriores: '',
            _agNovaNaoSalva: true
        });
        lista.push(novaOp);
        criadas.push(novaOp);
        // Operacoes recriadas nao clonam vinculos antigos de materiais (ficam limpas)
    });

    lista.sort(function(a, b) {
        var nA = obterNumeroCodigoOperacao(a);
        var nB = obterNumeroCodigoOperacao(b);
        if (nA !== nB) return nA - nB;
        var cabA = (a && (a.EhCabecalho === true || a.EhCabecalho == 1)) ? 0 : 1;
        var cabB = (b && (b.EhCabecalho === true || b.EhCabecalho == 1)) ? 0 : 1;
        if (cabA !== cabB) return cabA - cabB;
        return (Number(a && a.Sequencia) || 0) - (Number(b && b.Sequencia) || 0);
    });

    var resCorrecao = deveAplicarDeps
        ? corrigirDependenciasSequenciaOperacoes(lista)
        : { alteradas: [], totalAlteradas: 0 };
    return {
        criadas: criadas,
        correcao: resCorrecao
    };
}

function inativarOperacoesSequenciaNoServidor(opsPersistidas, modelData, onSuccess, onFailure) {
    var fila = (opsPersistidas || []).filter(function(op) {
        return op && op.CodigoDaOperacao && String(op.CodigoDaOperacao).trim() !== '' && op.Status != 2;
    }).slice();
    // Inativa de tras para frente (ex.: 023 antes de 022) para respeitar eventuais vinculos no banco
    fila.sort(function(a, b) {
        return obterNumeroCodigoOperacao(b) - obterNumeroCodigoOperacao(a);
    });
    if (fila.length === 0) {
        if (typeof onSuccess === 'function') onSuccess();
        return;
    }

    if (!window.Ext || !window.Ext.Ajax || typeof window.Ext.Ajax.request !== 'function') {
        if (typeof onFailure === 'function') onFailure('Ext.Ajax indisponivel.');
        return;
    }

    var idDocInt = parseInt(String(obterValorNaoVazio(modelData && modelData.IDDoDocumento, 0, 0)), 10);
    if (isNaN(idDocInt)) idDocInt = 0;

    var idx = 0;
    function executarProxima() {
        if (idx >= fila.length) {
            var refOp = fila[0] || {};
            var idProdInv = obterValorNaoVazio(modelData && modelData.IdDoProduto, refOp.IdDoProduto, '');
            var idRefInv = obterValorNaoVazio(modelData && modelData.IdDaReferencia, refOp.IdDaReferencia, '');
            var opcaoPcpInv = obterValorNaoVazio(modelData && modelData.OpcaoPcp, refOp.OpcaoPcp, '');
            if (String(idProdInv).trim() !== '') {
                invalidarCacheOperacoesAtivasPorProduto(idProdInv, idRefInv, opcaoPcpInv, idDocInt > 0 ? idDocInt : undefined);
            } else {
                invalidarCacheOperacoesAtivasLista();
            }
            if (typeof onSuccess === 'function') onSuccess();
            return;
        }
        var op = fila[idx++];
        window.Ext.Ajax.request({
            timeout: 600000,
            url: 'SequenciaDeOperacao/AtivarOuInativarOperacao',
            method: 'POST',
            params: {
                idProduto: String(obterValorNaoVazio(op.IdDoProduto, modelData && modelData.IdDoProduto, '')),
                idReferencia: String(obterValorNaoVazio(op.IdDaReferencia, modelData && modelData.IdDaReferencia, '')),
                opcaoPcp: String(obterValorNaoVazio(op.OpcaoPcp, modelData && modelData.OpcaoPcp, '0')),
                codigoOperacao: String(op.CodigoDaOperacao),
                idDoDocumento: idDocInt
            },
            success: function(resp) {
                try {
                    var json = window.Ext.decode ? window.Ext.decode(resp.responseText) : JSON.parse(resp.responseText);
                    if (json && json.success) {
                        op.Status = json.novoStatus || 2;
                        executarProxima();
                        return;
                    }
                    if (typeof onFailure === 'function') {
                        onFailure('Nao foi possivel inativar a operacao ' + op.CodigoDaOperacao + '.');
                    }
                } catch (e) {
                    if (typeof onFailure === 'function') {
                        onFailure('Erro ao interpretar resposta ao inativar ' + op.CodigoDaOperacao + '.');
                    }
                }
            },
            failure: function(resp) {
                var detalhes = '';
                try {
                    if (resp && resp.status) detalhes += ' (HTTP ' + resp.status + ')';
                    if (resp && resp.responseText) {
                        var parsed = window.Ext.decode ? window.Ext.decode(resp.responseText) : JSON.parse(resp.responseText);
                        var msgSrv = parsed && (parsed.message || parsed.Message);
                        if (msgSrv) detalhes += ': ' + msgSrv;
                    }
                } catch (e) {}
                if (typeof onFailure === 'function') {
                    onFailure('Falha ao inativar a operacao ' + op.CodigoDaOperacao + detalhes + '.');
                }
            }
        });
    }
    executarProxima();
}

function obterRegistrosCompletosStoreSequencia(store) {
    if (!store) return [];
    if (store.snapshot && store.snapshot.items) return store.snapshot.items;
    if (store.data && store.data.items) return store.data.items;
    if (typeof store.getRange === 'function') return store.getRange();
    return [];
}

function aplicarFiltroOcultarInativosSequencia(grid, ocultar) {
    if (!grid || grid.isDestroyed) return;
    var store = typeof grid.getStore === 'function' ? grid.getStore() : null;
    if (!store) return;

    var todos = obterRegistrosCompletosStoreSequencia(store);
    var codigosInativosMap = {};
    var qtdInativas = 0;

    todos.forEach(function(rec) {
        var d = rec && (rec.data || rec);
        if (!d) return;
        if ((d.EhCabecalho === true || d.EhCabecalho == 1) && d.Status == 2) {
            var cod = String(d.CodigoDaOperacaoInterno || d.CodigoDaOperacao || '').trim();
            if (cod && !codigosInativosMap[cod]) {
                codigosInativosMap[cod] = true;
                qtdInativas++;
            }
        }
    });

    var tb = grid.down ? grid.down('#tbAcoesSequenciaOperacoes') : null;
    var chk = tb && tb.down ? tb.down('#chkOcultarInativosSequencia') : null;
    if (chk && typeof chk.setBoxLabel === 'function') {
        chk.setBoxLabel(qtdInativas > 0 ? ('Ocultar Inativos (' + qtdInativas + ')') : 'Ocultar Inativos');
    }

    var deveOcultar = Boolean(ocultar);
    try {
        if (typeof store.clearFilter === 'function') {
            store.clearFilter(true);
        }
        if (deveOcultar && typeof store.filterBy === 'function') {
            store.filterBy(function(rec) {
                var d = rec && (rec.data || rec);
                if (!d) return true;
                if (d.Status == 2) return false;
                var cod = String(d.CodigoDaOperacaoInterno || d.CodigoDaOperacao || '').trim();
                if (cod && codigosInativosMap[cod]) return false;
                return true;
            });
        } else if (typeof store.fireEvent === 'function') {
            store.fireEvent('datachanged', store);
            store.fireEvent('refresh', store);
        }
    } catch (e) {}

    grid._agUltimaQtdInativas = qtdInativas;
    grid._agUltimoEstadoOcultar = deveOcultar;
}

function isGridOperacoesSequencia(grid) {
    if (!grid || grid.isDestroyed) return false;
    var itemId = grid.itemId || grid.itemid || '';
    if (itemId === 'listaDeOperacoesItem' || itemId === 'listaDeOperacoesItemPorDocumento') return true;
    if (grid.xtype === 'ListViewDeOperacoesEItensDaSequencia') return true;
    if (typeof grid.isXType === 'function' && grid.isXType('ListViewDeOperacoesEItensDaSequencia')) return true;
    return false;
}

function obterModelDataOperacoesPorGrid(grid) {
    if (!grid) return null;
    var curr = grid;
    for (var step = 0; step < 8 && curr; step++) {
        if (curr.config && curr.config.model && curr.config.model.data) {
            return curr.config.model.data;
        }
        curr = typeof curr.up === 'function' ? curr.up() : null;
    }
    return null;
}

function configurarGridOperacoesSequencia(grid) {
    if (!grid || grid.isDestroyed || !isGridOperacoesSequencia(grid)) return;
    try {
        var store = typeof grid.getStore === 'function' ? grid.getStore() : null;
        if (store && typeof store.loadData === 'function' && !store._agOcultarInativosLoadHooked) {
            var origLoadData = store.loadData;
            store.loadData = function() {
                var ret = origLoadData.apply(this, arguments);
                try {
                    aplicarFiltroOcultarInativosSequencia(grid, obterPreferenciaOcultarInativosSequencia());
                } catch (e) {}
                return ret;
            };
            store._agOcultarInativosLoadHooked = true;
        }

        var tb = grid.down ? grid.down('#tbAcoesSequenciaOperacoes') : null;
        if (!tb && typeof grid.addDocked === 'function' && window.Ext && typeof window.Ext.create === 'function') {
            var ocultarInicial = obterPreferenciaOcultarInativosSequencia();
            tb = Ext.create('Ext.toolbar.Toolbar', {
                itemId: 'tbAcoesSequenciaOperacoes',
                dock: 'top',
                items: [
                    {
                        xtype: 'button',
                        itemId: 'btnCorrigirDependenciasSequencia',
                        text: 'Corrigir Sequência',
                        tooltip: 'Limpa as dependências dos demais setores ativos, mantém apenas 022 (primeiro item ativo) e 023 (022 ou primeiro item ativo), e move 022/023 fora de ordem para o final',
                        cls: 'ag-btn-extjs ag-btn-destaque-csv',
                        handler: function() {
                            var modelData = obterModelDataOperacoesPorGrid(grid);
                            var stAtual = typeof grid.getStore === 'function' ? grid.getStore() : null;
                            var storeItems = obterRegistrosCompletosStoreSequencia(stAtual);

                            var ops = (modelData && Array.isArray(modelData.Operacoes))
                                ? modelData.Operacoes
                                : storeItems.map(function(rec) { return rec && rec.data; }).filter(Boolean);

                            var lbl = tb.down ? tb.down('#lblStatusCorrecaoDependencias') : null;

                            function finalizarCorrecaoApenas() {
                                var res = corrigirDependenciasSequenciaOperacoes(ops);
                                var porId = {};
                                var porCod = {};
                                ops.forEach(function(op) {
                                    if (!op || !(op.EhCabecalho === true || op.EhCabecalho == 1)) return;
                                    if (op.ID !== undefined && op.ID !== null) porId[op.ID] = op;
                                    var c = String(op.CodigoDaOperacaoInterno || op.CodigoDaOperacao || '').trim();
                                    if (c) porCod[c] = op;
                                });

                                storeItems.forEach(function(rec) {
                                    if (!rec || !rec.data) return;
                                    if (!(rec.data.EhCabecalho === true || rec.data.EhCabecalho == 1)) return;
                                    var matchOp = porId[rec.data.ID] || porCod[String(rec.data.CodigoDaOperacaoInterno || rec.data.CodigoDaOperacao || '').trim()];
                                    if (matchOp) {
                                        rec.data.OperacoesAnteriores = matchOp.OperacoesAnteriores;
                                    }
                                });

                                aplicarFiltroOcultarInativosSequencia(grid, obterPreferenciaOcultarInativosSequencia());
                                var view = typeof grid.getView === 'function' ? grid.getView() : null;
                                if (view && typeof view.refresh === 'function') view.refresh();

                                if (lbl && typeof lbl.setText === 'function') {
                                    if (res.totalAlteradas > 0) {
                                        lbl.setText(res.totalAlteradas + (res.totalAlteradas === 1
                                            ? ' operacao corrigida. Clique em Salvar para gravar.'
                                            : ' operacoes corrigidas. Clique em Salvar para gravar.'));
                                    } else {
                                        lbl.setText('Sequencia ja esta no padrao.');
                                    }
                                }
                            }

                            var plano = analisarReordenacaoFinalSequencia(ops);
                            if (!plano.precisaReordenar) {
                                finalizarCorrecaoApenas();
                                return;
                            }

                            var fmtListaOps = function(arr) {
                                return arr.map(function(op) {
                                    return String(op.CodigoDaOperacaoInterno || op.CodigoDaOperacao || '') + ' (' + (extrairCodigoPostoOperacao(op) || op.Descricao || '') + ')';
                                }).join(', ');
                            };
                            var mot = plano.motivos || {};
                            var linhasResumo = [];
                            if (mot.duplicadas && mot.duplicadas.length) linhasResumo.push('Duplicadas: ' + fmtListaOps(mot.duplicadas));
                            if (mot.nomeForaPadrao && mot.nomeForaPadrao.length) linhasResumo.push('Nome fora do padrao: ' + fmtListaOps(mot.nomeForaPadrao));
                            if (mot.comMateriais && mot.comMateriais.length) linhasResumo.push('Com vinculo de materiais: ' + fmtListaOps(mot.comMateriais));
                            if (mot.foraPadrao && mot.foraPadrao.length) linhasResumo.push('Setores fora do padrao (apenas inativar): ' + fmtListaOps(mot.foraPadrao));
                            if (mot.foraDeOrdem && mot.foraDeOrdem.length) linhasResumo.push('022/023 fora de ordem: ' + fmtListaOps(mot.foraDeOrdem));
                            if (plano.templatesParaRecriar && plano.templatesParaRecriar.length) {
                                var listaRecriar = plano.templatesParaRecriar.map(function(op) {
                                    return (extrairCodigoPostoOperacao(op) || '') + ' - ' + obterNomeExatoPostoOperacao(op);
                                }).join(', ');
                                linhasResumo.push('Recriar limpas na ordem padrao: ' + listaRecriar);
                            }
                            var msgConfirm = 'Alteracoes detectadas para padronizar a sequencia:<br/><br/>' +
                                linhasResumo.join('<br/>') +
                                '<br/><br/>Deseja executar automaticamente e corrigir todas as dependencias?';

                            if (window.Ext && window.Ext.Msg && typeof window.Ext.Msg.confirm === 'function') {
                                window.Ext.Msg.confirm('Corrigir Sequência', msgConfirm, function(respBtn) {
                                    if (respBtn !== 'yes') return;
                                    var mask = (window.Ext.LoadMask && window.Ext.getBody)
                                        ? new window.Ext.LoadMask(window.Ext.getBody(), { msg: 'Reorganizando sequencia...' })
                                        : null;
                                    if (mask) mask.show();

                                    var modelObj = obterModelOperacoesPorGrid(grid);

                                    function exibirErroReord(erroMsg) {
                                        if (mask) mask.hide();
                                        if (lbl && typeof lbl.setText === 'function') lbl.setText(erroMsg);
                                        if (window.Ext.Msg && typeof window.Ext.Msg.alert === 'function') {
                                            window.Ext.Msg.alert('Corrigir Sequência', erroMsg);
                                        }
                                    }

                                    function finalizarUiReord(textoSucesso) {
                                        if (mask) mask.hide();
                                        if (stAtual && typeof stAtual.loadData === 'function') {
                                            stAtual.loadData(ops);
                                        }
                                        var viewReord = typeof grid.getView === 'function' ? grid.getView() : null;
                                        if (viewReord && typeof viewReord.refresh === 'function') viewReord.refresh();
                                        if (lbl && typeof lbl.setText === 'function') lbl.setText(textoSucesso);
                                    }

                                    function executarInativacaoEReordenacao() {
                                        inativarOperacoesSequenciaNoServidor(
                                            plano.paraInativar,
                                            modelData,
                                            function() {
                                                // Etapa 1: recria operacoes limpas na ordem padrao SEM dependencias
                                                var resReord = aplicarReordenacaoFinalSequencia(ops, plano, modelData, { aplicarDependencias: false });
                                                if (modelObj && typeof modelObj.save === 'function') {
                                                    if (resReord.criadas.length > 0) {
                                                        // Save 1: registra as novas operacoes no banco antes de referenciar dependencias
                                                        salvarModeloSequenciaOperacoes(
                                                            modelObj,
                                                            ops,
                                                            grid,
                                                            function() {
                                                                // Save 2: aplica dependencias padrao e salva
                                                                corrigirDependenciasSequenciaOperacoes(ops);
                                                                salvarModeloSequenciaOperacoes(
                                                                    modelObj,
                                                                    ops,
                                                                    grid,
                                                                    function() {
                                                                        finalizarUiReord('Sequencia padronizada (' + plano.paraInativar.length + ' inativada(s), ' + resReord.criadas.length + ' recriada(s)), dependencias aplicadas e salvas.');
                                                                    },
                                                                    exibirErroReord
                                                                );
                                                            },
                                                            exibirErroReord
                                                        );
                                                    } else {
                                                        corrigirDependenciasSequenciaOperacoes(ops);
                                                        salvarModeloSequenciaOperacoes(
                                                            modelObj,
                                                            ops,
                                                            grid,
                                                            function() {
                                                                finalizarUiReord('Sequencia padronizada (' + plano.paraInativar.length + ' inativada(s)), dependencias aplicadas e salvas.');
                                                            },
                                                            exibirErroReord
                                                        );
                                                    }
                                                } else {
                                                    corrigirDependenciasSequenciaOperacoes(ops);
                                                    finalizarUiReord('Sequencia padronizada (' + plano.paraInativar.length + ' inativada(s), ' + resReord.criadas.length + ' recriada(s)) e dependencias corrigidas. Clique em Salvar para gravar.');
                                                }
                                            },
                                            exibirErroReord
                                        );
                                    }

                                    var resLimpeza = limparDependenciasAntesDeInativar(ops, plano.paraInativar);
                                    if (resLimpeza.alterou && modelObj && typeof modelObj.save === 'function') {
                                        salvarModeloSequenciaOperacoes(
                                            modelObj,
                                            ops,
                                            grid,
                                            executarInativacaoEReordenacao,
                                            function() {
                                                exibirErroReord('Nao foi possivel limpar as dependencias antes de inativar.');
                                            }
                                        );
                                    } else {
                                        executarInativacaoEReordenacao();
                                    }
                                });
                            }
                        }
                    },
                    { xtype: 'tbseparator', itemId: 'sepOcultarInativosSeq' },
                    {
                        xtype: 'checkboxfield',
                        itemId: 'chkOcultarInativosSequencia',
                        boxLabel: 'Ocultar Inativos',
                        checked: ocultarInicial,
                        cls: 'ag-checkbox-extjs',
                        listeners: {
                            change: function(campo, novoValor) {
                                salvarPreferenciaOcultarInativosSequencia(!!novoValor);
                                aplicarFiltroOcultarInativosSequencia(grid, !!novoValor);
                            }
                        }
                    },
                    {
                        xtype: 'tbtext',
                        itemId: 'lblStatusCorrecaoDependencias',
                        text: '',
                        style: 'margin-left: 8px; color: #15428b; font-size: 11px; font-weight: bold;'
                    }
                ]
            });
            grid.addDocked(tb);
            aplicarFiltroOcultarInativosSequencia(grid, ocultarInicial);
        } else if (tb) {
            var chkExist = tb.down ? tb.down('#chkOcultarInativosSequencia') : null;
            var prefAtual = obterPreferenciaOcultarInativosSequencia();
            if (chkExist && chkExist.getValue() !== prefAtual) {
                chkExist.suspendEvents(false);
                chkExist.setValue(prefAtual);
                chkExist.resumeEvents();
            }

            var todosAtuais = obterRegistrosCompletosStoreSequencia(store);
            var qtdInatAtual = 0;
            todosAtuais.forEach(function(rec) {
                var d = rec && (rec.data || rec);
                if (d && (d.EhCabecalho === true || d.EhCabecalho == 1) && d.Status == 2) qtdInatAtual++;
            });
            if (grid._agUltimaQtdInativas !== qtdInatAtual || grid._agUltimoEstadoOcultar !== prefAtual) {
                aplicarFiltroOcultarInativosSequencia(grid, prefAtual);
            }
        }

        if (tb && window._agUltimoAvisoCopiaSemInativos) {
            var aviso = window._agUltimoAvisoCopiaSemInativos;
            var modelAtual = obterModelDataOperacoesPorGrid(grid);
            var idProdAtual = modelAtual ? String(modelAtual.IdDoProduto || '').trim().toUpperCase() : '';
            var idProdAviso = String(aviso.idProduto || '').trim().toUpperCase();
            if ((Date.now() - aviso.ts < 15000) && (!idProdAviso || !idProdAtual || idProdAtual === idProdAviso)) {
                var lblAviso = tb.down ? tb.down('#lblStatusCorrecaoDependencias') : null;
                if (lblAviso && typeof lblAviso.setText === 'function') {
                    lblAviso.setText(aviso.msg);
                }
                window._agUltimoAvisoCopiaSemInativos = null;
            }
        }
    } catch (e) {
        console.warn('[ERP Optimizer] Erro ao configurar toolbar de Sequencia de Operacoes:', e);
    }
}

function configurarGridsOperacoesSequencia() {
    if (!window.Ext || !window.Ext.ComponentQuery) return;
    try {
        var grids = window.Ext.ComponentQuery.query('ListViewDeOperacoesEItensDaSequencia, [itemid=listaDeOperacoesItem], [itemid=listaDeOperacoesItemPorDocumento]') || [];
        for (var i = 0; i < grids.length; i++) {
            configurarGridOperacoesSequencia(grids[i]);
        }
    } catch (e) {}
}

var AG_CACHE_OPS_ATIVAS_LISTA = {};
var AG_CACHE_OPS_ATIVAS_TTL_MS = 600000;

function normalizarTokenCacheSequencia(v) {
    if (v === null || v === undefined) return '';
    return String(v).trim().toUpperCase();
}

function isStoreListaSequenciaOperacao(store) {
    if (!store) return false;
    try {
        var cls = store.$className ? String(store.$className) : '';
        if (cls.indexOf('StoreDeSequenciaDeOperacao') !== -1 && cls.indexOf('AtualizacaoDeEstoque') === -1) {
            return true;
        }
        var proxy = store.proxy || (typeof store.getProxy === 'function' ? store.getProxy() : null);
        var url = (proxy && proxy.url) ? String(proxy.url) : '';
        if (url.indexOf('SequenciaDeOperacao/Listar') !== -1 || url.indexOf('SequenciaDeOperacaoPorDocumento/Listar') !== -1) {
            return true;
        }
    } catch (e) {}
    return false;
}

function isStoreListaSequenciaPorDocumento(store) {
    if (!store) return false;
    try {
        var cls = store.$className ? String(store.$className) : '';
        if (cls.indexOf('StoreDeSequenciaDeOperacaoPorDocumento') !== -1) return true;
        var proxy = store.proxy || (typeof store.getProxy === 'function' ? store.getProxy() : null);
        var url = (proxy && proxy.url) ? String(proxy.url) : '';
        if (url.indexOf('SequenciaDeOperacaoPorDocumento/') !== -1) return true;
    } catch (e) {}
    return false;
}

function obterEndpointDetalhePorStore(store, ehPorDocOverride) {
    var ehPorDoc = (ehPorDocOverride !== undefined && ehPorDocOverride !== null)
        ? Boolean(ehPorDocOverride)
        : isStoreListaSequenciaPorDocumento(store);
    return ehPorDoc ? 'SequenciaDeOperacaoPorDocumento/ObterPorId' : 'SequenciaDeOperacao/ObterPorId';
}

function invalidarCacheOperacoesAtivasLista(idOpcional, ehPorDocOpcional) {
    if (idOpcional === undefined || idOpcional === null || String(idOpcional).trim() === '') {
        AG_CACHE_OPS_ATIVAS_LISTA = {};
        return;
    }
    var idStr = String(idOpcional).trim();
    if (ehPorDocOpcional !== undefined && ehPorDocOpcional !== null) {
        var endpoint = ehPorDocOpcional ? 'SequenciaDeOperacaoPorDocumento/ObterPorId' : 'SequenciaDeOperacao/ObterPorId';
        delete AG_CACHE_OPS_ATIVAS_LISTA[endpoint + '|' + idStr];
        return;
    }
    var suffix = '|' + idStr;
    var keys = Object.keys(AG_CACHE_OPS_ATIVAS_LISTA);
    for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (k.length >= suffix.length && k.slice(-suffix.length) === suffix) {
            delete AG_CACHE_OPS_ATIVAS_LISTA[k];
        }
    }
}

function atualizarCacheOperacoesAtivasPorItem(id, operacoes, ehPorDoc, meta) {
    if (id === undefined || id === null) return false;
    var idStr = String(id).trim();
    if (!idStr) return false;
    var descAtiva = formatarDescricaoOperacoesAtivas(operacoes);
    var endpoint = ehPorDoc ? 'SequenciaDeOperacaoPorDocumento/ObterPorId' : 'SequenciaDeOperacao/ObterPorId';
    var cacheKey = endpoint + '|' + idStr;
    if (descAtiva === null) {
        delete AG_CACHE_OPS_ATIVAS_LISTA[cacheKey];
        return false;
    }
    var m = meta || {};
    var existente = AG_CACHE_OPS_ATIVAS_LISTA[cacheKey] || {};
    var docMeta = obterValorNaoVazio(m.IDDoDocumento, m.IdDoDocumento, '');
    if (docMeta === '') {
        docMeta = obterValorNaoVazio(m.idDoDocumento, existente.idDoDocumento, '');
    }
    AG_CACHE_OPS_ATIVAS_LISTA[cacheKey] = {
        desc: descAtiva,
        ts: Date.now(),
        id: idStr,
        ehPorDoc: Boolean(ehPorDoc),
        idProduto: normalizarTokenCacheSequencia(obterValorNaoVazio(m.IdDoProduto, m.idProduto, existente.idProduto || '')),
        idReferencia: normalizarTokenCacheSequencia(obterValorNaoVazio(m.IdDaReferencia, m.idReferencia, existente.idReferencia || '')),
        opcaoPcp: normalizarTokenCacheSequencia(obterValorNaoVazio(m.OpcaoPcp, m.opcaoPcp, existente.opcaoPcp || '')),
        idDoDocumento: normalizarTokenCacheSequencia(docMeta)
    };
    return true;
}

function invalidarCacheOperacoesAtivasPorProduto(idProduto, idReferencia, opcaoPcp, idDoDocumento) {
    var prodNorm = normalizarTokenCacheSequencia(idProduto);
    if (!prodNorm) return 0;
    var refNorm = normalizarTokenCacheSequencia(idReferencia);
    var pcpNorm = normalizarTokenCacheSequencia(opcaoPcp);
    var docNorm = normalizarTokenCacheSequencia(idDoDocumento);
    if (docNorm === '0') docNorm = '';

    var removidos = 0;
    var keys = Object.keys(AG_CACHE_OPS_ATIVAS_LISTA);
    for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var entry = AG_CACHE_OPS_ATIVAS_LISTA[k];
        if (!entry) continue;
        if (entry.idProduto !== prodNorm) continue;
        if (refNorm !== '' && entry.idReferencia !== '' && entry.idReferencia !== refNorm) continue;
        if (pcpNorm !== '' && entry.opcaoPcp !== '' && entry.opcaoPcp !== pcpNorm) continue;
        if (docNorm !== '') {
            if (!entry.ehPorDoc) continue;
            var entryDoc = entry.idDoDocumento === '0' ? '' : entry.idDoDocumento;
            if (entryDoc !== '' && entryDoc !== docNorm) continue;
        }
        delete AG_CACHE_OPS_ATIVAS_LISTA[k];
        removidos++;
    }
    return removidos;
}

function formatarDescricaoOperacoesAtivas(operacoes) {
    if (!Array.isArray(operacoes)) return null;
    var ativas = operacoes.filter(function(op) {
        if (!op) return false;
        if (!(op.EhCabecalho === true || op.EhCabecalho == 1)) return false;
        return op.Status != 2;
    }).slice();

    ativas.sort(function(a, b) {
        return obterNumeroCodigoOperacao(a) - obterNumeroCodigoOperacao(b);
    });

    var nomes = [];
    for (var i = 0; i < ativas.length; i++) {
        var op = ativas[i];
        var desc = (op.Descricao !== null && op.Descricao !== undefined) ? String(op.Descricao).trim() : '';
        if (!desc && op.IDNomePostoDeTrabalho) {
            desc = extrairNomeDoPosto(String(op.IDNomePostoDeTrabalho));
        }
        if (desc) nomes.push(desc);
    }
    return nomes.join(';');
}

function isListViewSequenciaOperacao(grid) {
    if (!grid || grid.isDestroyed) return false;
    try {
        var xtype = grid.xtype || '';
        if (xtype === 'ListViewDeSequenciaDeOperacao' || xtype === 'ListViewDeSequenciaDeOperacaoPorDocumento') return true;
        if (typeof grid.isXType === 'function' && (grid.isXType('ListViewDeSequenciaDeOperacao') || grid.isXType('ListViewDeSequenciaDeOperacaoPorDocumento'))) return true;
        var itemId = grid.itemId || grid.itemid || '';
        if (itemId === 'ListViewDeSequenciaDeOperacao' || itemId === 'ListViewDeSequenciaDeOperacaoPorDocumento') return true;
        var store = typeof grid.getStore === 'function' ? grid.getStore() : grid.store;
        var url = (store && store.proxy && store.proxy.url) ? String(store.proxy.url) : '';
        if (url.indexOf('SequenciaDeOperacao/Listar') !== -1 || url.indexOf('SequenciaDeOperacaoPorDocumento/Listar') !== -1) return true;
    } catch (e) {}
    return false;
}

function obterEndpointDetalheSequenciaLista(grid) {
    if (!grid) return 'SequenciaDeOperacao/ObterPorId';
    var xtype = grid.xtype || '';
    var itemId = grid.itemId || grid.itemid || '';
    var store = typeof grid.getStore === 'function' ? grid.getStore() : grid.store;
    var url = (store && store.proxy && store.proxy.url) ? String(store.proxy.url) : '';
    var ehPorDoc = (
        xtype === 'ListViewDeSequenciaDeOperacaoPorDocumento' ||
        itemId === 'ListViewDeSequenciaDeOperacaoPorDocumento' ||
        (typeof grid.isXType === 'function' && grid.isXType('ListViewDeSequenciaDeOperacaoPorDocumento')) ||
        url.indexOf('SequenciaDeOperacaoPorDocumento/') !== -1
    );
    return ehPorDoc ? 'SequenciaDeOperacaoPorDocumento/ObterPorId' : 'SequenciaDeOperacao/ObterPorId';
}

function enriquecerRegistrosSequenciaAntesDaPintura(store, records, urlDetalhe, ehPorDoc, token, callback) {
    if (!Array.isArray(records) || records.length === 0) {
        if (typeof callback === 'function') callback();
        return;
    }

    var agora = Date.now();
    var pendentes = [];

    for (var i = 0; i < records.length; i++) {
        var rec = records[i];
        if (!rec || !rec.data) continue;
        var rawId = (typeof rec.get === 'function') ? rec.get('ID') : rec.data.ID;
        var idStr = (rawId === null || rawId === undefined) ? '' : String(rawId).trim();
        if (!idStr) continue;

        var cacheKey = urlDetalhe + '|' + idStr;
        var cached = AG_CACHE_OPS_ATIVAS_LISTA[cacheKey];
        if (cached && (agora - cached.ts < AG_CACHE_OPS_ATIVAS_TTL_MS)) {
            if (cached.desc !== null && rec.data.Descricao !== cached.desc) {
                rec.data.Descricao = cached.desc;
            }
            if (!cached.idProduto && rec.data.IdDoProduto !== undefined && rec.data.IdDoProduto !== null) {
                cached.idProduto = normalizarTokenCacheSequencia(rec.data.IdDoProduto);
            }
            if (!cached.idReferencia && rec.data.IdDaReferencia !== undefined && rec.data.IdDaReferencia !== null) {
                cached.idReferencia = normalizarTokenCacheSequencia(rec.data.IdDaReferencia);
            }
            if (!cached.opcaoPcp && rec.data.OpcaoPcp !== undefined && rec.data.OpcaoPcp !== null) {
                cached.opcaoPcp = normalizarTokenCacheSequencia(rec.data.OpcaoPcp);
            }
            if (!cached.idDoDocumento) {
                var docRec = obterValorNaoVazio(rec.data.IdDoDocumento, rec.data.IDDoDocumento, '');
                if (docRec !== '') cached.idDoDocumento = normalizarTokenCacheSequencia(docRec);
            }
        } else {
            pendentes.push({ rec: rec, id: idStr, cacheKey: cacheKey, meta: rec.data });
        }
    }

    if (pendentes.length === 0 || !window.Ext || !window.Ext.Ajax || typeof window.Ext.Ajax.request !== 'function') {
        if (typeof callback === 'function') callback();
        return;
    }

    var finalizado = false;
    var timerSeguranca = null;

    function concluirUmaVez() {
        if (finalizado) return;
        finalizado = true;
        if (timerSeguranca !== null) {
            clearTimeout(timerSeguranca);
            timerSeguranca = null;
        }
        if (store && (store.isDestroyed || store._agSeqAtivasToken !== token)) return;
        if (typeof callback === 'function') callback();
    }

    var maxConcorrencia = 6;
    var emAndamento = 0;
    var idxFila = 0;

    function finalizarItem() {
        emAndamento--;
        if (finalizado) return;
        if (store && (store.isDestroyed || store._agSeqAtivasToken !== token)) {
            finalizado = true;
            if (timerSeguranca !== null) {
                clearTimeout(timerSeguranca);
                timerSeguranca = null;
            }
            return;
        }
        if (idxFila < pendentes.length) {
            dispararProximos();
        } else if (emAndamento === 0) {
            concluirUmaVez();
        }
    }

    function dispararProximos() {
        while (!finalizado && emAndamento < maxConcorrencia && idxFila < pendentes.length) {
            if (store && (store.isDestroyed || store._agSeqAtivasToken !== token)) {
                finalizado = true;
                if (timerSeguranca !== null) {
                    clearTimeout(timerSeguranca);
                    timerSeguranca = null;
                }
                return;
            }
            (function(item) {
                emAndamento++;
                window.Ext.Ajax.request({
                    url: urlDetalhe,
                    method: 'GET',
                    params: { id: item.id },
                    timeout: 12000,
                    success: function(resp) {
                        try {
                            if (finalizado || (store && (store.isDestroyed || store._agSeqAtivasToken !== token))) {
                                return;
                            }
                            var json = (window.Ext.decode ? window.Ext.decode(resp.responseText) : JSON.parse(resp.responseText));
                            var ent = json && (json.Entidade || json.entidade);
                            var ops = ent && (ent.Operacoes || ent.operacoes);
                            var descAtiva = formatarDescricaoOperacoesAtivas(ops);
                            if (descAtiva !== null) {
                                atualizarCacheOperacoesAtivasPorItem(item.id, ops, ehPorDoc, ent || item.meta);
                                if (item.rec && item.rec.data && item.rec.data.Descricao !== descAtiva) {
                                    item.rec.data.Descricao = descAtiva;
                                }
                            }
                        } catch (e) {}
                        finally {
                            finalizarItem();
                        }
                    },
                    failure: function() {
                        finalizarItem();
                    }
                });
            })(pendentes[idxFila++]);
        }
    }

    dispararProximos();
    if (!finalizado) {
        timerSeguranca = setTimeout(function() {
            concluirUmaVez();
        }, 12000);
    }
}

function configurarInterceptacaoOnProxyLoadSequencia(target, ehPorDocOverride, isProto) {
    if (!target) return;

    if (!isProto && !target._agSeqBeforeLoadHooked && typeof target.on === 'function') {
        target.on('beforeload', function() {
            this._agSeqAtivasToken = (this._agSeqAtivasToken || 0) + 1;
        });
        target._agSeqBeforeLoadHooked = true;
    }

    if (target._agSeqOnProxyLoadHooked) return;
    var origOnProxyLoad = target.onProxyLoad;
    if (typeof origOnProxyLoad !== 'function') return;

    target.onProxyLoad = function(operation) {
        var me = this;
        if (!me._agSeqBeforeLoadHooked && typeof me.on === 'function') {
            me.on('beforeload', function() {
                this._agSeqAtivasToken = (this._agSeqAtivasToken || 0) + 1;
            });
            me._agSeqBeforeLoadHooked = true;
        }

        if (!operation || (typeof operation.wasSuccessful === 'function' && !operation.wasSuccessful())) {
            return origOnProxyLoad.apply(me, arguments);
        }

        var records = (typeof operation.getRecords === 'function' ? operation.getRecords() : []) || [];
        if (records.length === 0) {
            var resSet = typeof operation.getResultSet === 'function' ? operation.getResultSet() : null;
            var total = (resSet && resSet.total !== undefined && resSet.total !== null) ? Number(resSet.total) : Number(me.totalCount || 0);
            var retVazio = origOnProxyLoad.apply(me, arguments);
            if (me.currentPage > 1 && total > 0 && typeof me.loadPage === 'function') {
                var ultimaPagina = Math.max(1, Math.ceil(total / (me.pageSize || 30)));
                if (ultimaPagina < me.currentPage) {
                    me.loadPage(ultimaPagina);
                }
            }
            return retVazio;
        }

        var ehPorDoc = (ehPorDocOverride !== undefined && ehPorDocOverride !== null)
            ? Boolean(ehPorDocOverride)
            : isStoreListaSequenciaPorDocumento(me);
        var urlDetalhe = obterEndpointDetalhePorStore(me, ehPorDoc);
        var token = (me._agSeqAtivasToken || 0) + 1;
        me._agSeqAtivasToken = token;
        var origArgs = arguments;

        enriquecerRegistrosSequenciaAntesDaPintura(me, records, urlDetalhe, ehPorDoc, token, function() {
            if (me.isDestroyed || me._agSeqAtivasToken !== token) return;
            me._agSeqUltimaCargaEnriquecida = true;
            origOnProxyLoad.apply(me, origArgs);
        });
    };
    target._agSeqOnProxyLoadHooked = true;
}

function recarregarStoreMantendoPaginaSequencia(b) {
    var st = b && b.store;
    if (!st || !isStoreListaSequenciaOperacao(st)) return false;

    var paginaAtual = parseInt(st.currentPage, 10);
    if (isNaN(paginaAtual) || paginaAtual < 1) paginaAtual = 1;

    var idSelecionado = null;
    var gridLista = b.grid;
    try {
        if (gridLista && !gridLista.isDestroyed && typeof gridLista.getSelectionModel === 'function') {
            var selModel = gridLista.getSelectionModel();
            var sels = selModel && typeof selModel.getSelection === 'function' ? selModel.getSelection() : [];
            if (sels && sels.length > 0 && sels[0]) {
                var rawSelId = typeof sels[0].get === 'function' ? sels[0].get('ID') : (sels[0].data && sels[0].data.ID);
                if (rawSelId !== undefined && rawSelId !== null && String(rawSelId).trim() !== '') {
                    idSelecionado = String(rawSelId).trim();
                }
            }
        }
    } catch (e) {}

    var onAfterLoad = function(records) {
        if (!idSelecionado || !gridLista || gridLista.isDestroyed) return;
        try {
            var sm = typeof gridLista.getSelectionModel === 'function' ? gridLista.getSelectionModel() : null;
            if (!sm || typeof sm.select !== 'function') return;
            var listaRecs = Array.isArray(records) ? records : ((st.data && st.data.items) ? st.data.items : []);
            for (var i = 0; i < listaRecs.length; i++) {
                var r = listaRecs[i];
                var rid = r && (typeof r.get === 'function' ? r.get('ID') : (r.data && r.data.ID));
                if (rid !== undefined && rid !== null && String(rid).trim() === idSelecionado) {
                    sm.select(r, false, true);
                    break;
                }
            }
        } catch (e) {}
    };

    if (typeof st.loadPage === 'function') {
        st.loadPage(paginaAtual, { callback: onAfterLoad });
    } else {
        st.currentPage = paginaAtual;
        if (typeof st.load === 'function') {
            st.load({ callback: onAfterLoad });
        }
    }
    return true;
}

function atualizarOperacoesAtivasNaListaSequencia(grid) {
    if (!grid || grid.isDestroyed || !isListViewSequenciaOperacao(grid)) return;
    var store = typeof grid.getStore === 'function' ? grid.getStore() : grid.store;
    if (!store) return;

    var records = (store.data && store.data.items)
        ? store.data.items
        : (typeof store.getRange === 'function' ? store.getRange() : []);
    if (!records || records.length === 0) return;

    var token = (store._agSeqAtivasToken || 0) + 1;
    store._agSeqAtivasToken = token;

    var urlDetalhe = obterEndpointDetalheSequenciaLista(grid);
    var view = typeof grid.getView === 'function' ? grid.getView() : null;
    var agora = Date.now();
    var pendentes = [];
    var houveMudanca = false;

    for (var i = 0; i < records.length; i++) {
        var rec = records[i];
        if (!rec || !rec.data) continue;
        var rawId = (typeof rec.get === 'function') ? rec.get('ID') : rec.data.ID;
        var idStr = (rawId === null || rawId === undefined) ? '' : String(rawId).trim();
        if (!idStr) continue;

        var cacheKey = urlDetalhe + '|' + idStr;
        var cached = AG_CACHE_OPS_ATIVAS_LISTA[cacheKey];
        if (cached && (agora - cached.ts < AG_CACHE_OPS_ATIVAS_TTL_MS)) {
            if (cached.desc !== null && rec.data.Descricao !== cached.desc) {
                rec.data.Descricao = cached.desc;
                houveMudanca = true;
                if (view && typeof view.refreshNode === 'function') {
                    try { view.refreshNode(i); } catch (e) {}
                }
            }
        } else {
            pendentes.push({ rec: rec, id: idStr, cacheKey: cacheKey, rowIndex: i });
        }
    }

    if (pendentes.length === 0) {
        if (houveMudanca && view && typeof view.refresh === 'function') {
            try { view.refresh(); } catch (e) {}
        }
        return;
    }

    if (!window.Ext || !window.Ext.Ajax || typeof window.Ext.Ajax.request !== 'function') {
        return;
    }

    var maxConcorrencia = 4;
    var emAndamento = 0;
    var idxFila = 0;

    function finalizarItem() {
        emAndamento--;
        if (grid.isDestroyed || store._agSeqAtivasToken !== token) return;
        if (idxFila < pendentes.length) {
            dispararProximos();
        } else if (emAndamento === 0 && houveMudanca && view && typeof view.refresh === 'function') {
            try { view.refresh(); } catch (e) {}
        }
    }

    function dispararProximos() {
        while (emAndamento < maxConcorrencia && idxFila < pendentes.length) {
            (function(item) {
                emAndamento++;
                window.Ext.Ajax.request({
                    url: urlDetalhe,
                    method: 'GET',
                    params: { id: item.id },
                    timeout: 30000,
                    success: function(resp) {
                        try {
                            if (grid.isDestroyed || store._agSeqAtivasToken !== token) {
                                return;
                            }
                            var json = (window.Ext.decode ? window.Ext.decode(resp.responseText) : JSON.parse(resp.responseText));
                            var ent = json && (json.Entidade || json.entidade);
                            var ops = ent && (ent.Operacoes || ent.operacoes);
                            var descAtiva = formatarDescricaoOperacoesAtivas(ops);
                            if (descAtiva !== null) {
                                atualizarCacheOperacoesAtivasPorItem(item.id, ops, urlDetalhe.indexOf('PorDocumento') !== -1, ent || (item.rec && item.rec.data));
                                if (item.rec && item.rec.data && item.rec.data.Descricao !== descAtiva) {
                                    item.rec.data.Descricao = descAtiva;
                                    houveMudanca = true;
                                    if (view && typeof view.refreshNode === 'function') {
                                        try { view.refreshNode(item.rowIndex); } catch (e) {}
                                    }
                                }
                            }
                        } catch (e) {}
                        finally {
                            finalizarItem();
                        }
                    },
                    failure: function() {
                        finalizarItem();
                    }
                });
            })(pendentes[idxFila++]);
        }
    }

    dispararProximos();
}

function mapearCampoOrdenacaoListaSequencia(prop) {
    var campo = (prop === null || prop === undefined) ? '' : String(prop).trim();
    if (!campo) return null;
    var mapa = {
        IDReferenciaProduto: 'IdDoProduto',
        ID: 'IdDoProduto',
        IDCompleto: 'IdDoProduto',
        IDNomeProduto: 'NomeProduto',
        NumeroCompletoDocumento: 'ChaveFatoDocumento',
        NumeroItemESubItem: 'NumeroDoItem',
        IdDoProduto: 'IdDoProduto',
        IdDaReferencia: 'IdDaReferencia',
        NomeProduto: 'NomeProduto',
        OpcaoPcp: 'OpcaoPcp',
        ChaveFatoDocumento: 'ChaveFatoDocumento',
        NumeroDoItem: 'NumeroDoItem',
        NumeroDoSubItem: 'NumeroDoSubItem'
    };
    return Object.prototype.hasOwnProperty.call(mapa, campo) ? mapa[campo] : null;
}

function configurarOrdenacaoListaSequencia(grid) {
    if (!grid || grid.isDestroyed) return;
    var store = typeof grid.getStore === 'function' ? grid.getStore() : grid.store;
    if (!store) return;

    // 1. Mapeia sorters enviados ao servidor (proxy.encodeSorters) para campos EF reais
    //    evitando erro LINQ "The method 'Skip' is only supported for sorted input"
    var proxy = store.proxy || (typeof store.getProxy === 'function' ? store.getProxy() : null);
    if (proxy && typeof proxy.encodeSorters === 'function' && !proxy._agSeqEncodeSortersHooked) {
        var origEncodeSorters = proxy.encodeSorters;
        proxy.encodeSorters = function(sorters) {
            var lista = Array.isArray(sorters) ? sorters : [];
            var clonados = lista.map(function(s) {
                var prop = s && (s.property || (typeof s.getProperty === 'function' ? s.getProperty() : ''));
                var dir = (s && (s.direction || (typeof s.getDirection === 'function' ? s.getDirection() : 'ASC'))) || 'ASC';
                var mapped = mapearCampoOrdenacaoListaSequencia(prop) || 'IdDoProduto';
                return {
                    property: mapped,
                    direction: dir,
                    getProperty: function() { return mapped; },
                    getDirection: function() { return dir; }
                };
            });
            return origEncodeSorters.call(this, clonados);
        };
        proxy._agSeqEncodeSortersHooked = true;
    }

    // 2. Campos calculados sem mapeamento EF (ex.: Descricao / Operacoes) ordenam localmente na pagina
    if (typeof store.sort === 'function' && !store._agListaSeqSortHooked) {
        var origSort = store.sort;
        store.sort = function(sorters, direction) {
            var prop = null;
            var dir = 'ASC';
            if (typeof sorters === 'string') {
                prop = sorters;
                dir = direction || 'ASC';
            } else if (Array.isArray(sorters) && sorters.length > 0 && sorters[0]) {
                prop = sorters[0].property;
                dir = sorters[0].direction || direction || 'ASC';
            } else if (sorters && typeof sorters === 'object') {
                prop = sorters.property;
                dir = sorters.direction || direction || 'ASC';
            }

            if (prop && mapearCampoOrdenacaoListaSequencia(prop) === null && this.data && typeof this.data.sortBy === 'function') {
                var dirNorm = String(dir || 'ASC').toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
                var mult = dirNorm === 'DESC' ? -1 : 1;
                var cmpFn = function(r1, r2) {
                    var sA = String((r1 && (typeof r1.get === 'function' ? r1.get(prop) : (r1.data && r1.data[prop]))) || '').trim();
                    var sB = String((r2 && (typeof r2.get === 'function' ? r2.get(prop) : (r2.data && r2.data[prop]))) || '').trim();
                    if (!sA && !sB) return 0;
                    if (!sA) return 1;
                    if (!sB) return -1;
                    return compararStringsNaturaisManutencao(sA, sB) * mult;
                };

                try {
                    if (this.sorters && typeof this.sorters.clear === 'function' && typeof this.decodeSorters === 'function') {
                        this.sorters.clear();
                        this.sorters.addAll(this.decodeSorters([{ property: prop, direction: dirNorm }]));
                    }
                } catch (e) {}

                if (this.snapshot && typeof this.snapshot.sortBy === 'function') {
                    this.snapshot.sortBy(cmpFn);
                }
                this.data.sortBy(cmpFn);

                if (typeof this.fireEvent === 'function') {
                    this.fireEvent('datachanged', this);
                    this.fireEvent('refresh', this);
                }

                try {
                    var cols = (grid.headerCt && typeof grid.headerCt.getGridColumns === 'function')
                        ? grid.headerCt.getGridColumns()
                        : (grid.columns || []);
                    cols.forEach(function(col) {
                        if (!col || typeof col.setSortState !== 'function') return;
                        if (col.dataIndex === prop) {
                            col.setSortState(dirNorm, false, true);
                        } else if (col.sortState) {
                            col.setSortState(null, true, true);
                        }
                    });
                } catch (e) {}
                return;
            }

            return origSort.apply(this, arguments);
        };
        store._agListaSeqSortHooked = true;
    }
}

function transformarColunasListaSequencia(colunasOriginais) {
    if (!Array.isArray(colunasOriginais)) return colunasOriginais;
    return colunasOriginais.map(function(col) {
        if (!col) return col;
        var clone = Object.assign({}, col);
        if (clone.dataIndex === 'OpcaoPcp') {
            clone.hidden = true;
        } else if (clone.dataIndex === 'IDReferenciaProduto') {
            clone.width = 22;
        } else if (clone.dataIndex === 'NomeProduto') {
            clone.width = 78;
        } else if (clone.dataIndex === 'Descricao') {
            clone.width = 145;
        }
        return clone;
    });
}

function configurarListViewSequenciaDeOperacao(grid) {
    if (!grid || grid.isDestroyed || !isListViewSequenciaOperacao(grid)) return;
    var store = typeof grid.getStore === 'function' ? grid.getStore() : grid.store;
    if (!store) return;

    if (!grid._agListaColunasAjustadas && grid.headerCt && typeof grid.headerCt.getGridColumns === 'function') {
        try {
            var colsAtuais = grid.headerCt.getGridColumns() || [];
            var alterouCol = false;
            colsAtuais.forEach(function(col) {
                if (!col) return;
                if (col.dataIndex === 'OpcaoPcp' && !col.hidden) {
                    if (typeof col.hide === 'function') col.hide();
                    else if (typeof col.setVisible === 'function') col.setVisible(false);
                    alterouCol = true;
                } else if (col.dataIndex === 'NomeProduto') {
                    col.flex = 78;
                    alterouCol = true;
                } else if (col.dataIndex === 'Descricao') {
                    col.flex = 145;
                    alterouCol = true;
                }
            });
            if (alterouCol && typeof grid.headerCt.doLayout === 'function') {
                grid.headerCt.doLayout();
            } else if (alterouCol && typeof grid.doLayout === 'function') {
                grid.doLayout();
            }
            grid._agListaColunasAjustadas = true;
        } catch (e) {}
    }

    configurarOrdenacaoListaSequencia(grid);

    var ehPorDocGrid = isStoreListaSequenciaPorDocumento(store) ||
        grid.xtype === 'ListViewDeSequenciaDeOperacaoPorDocumento' ||
        grid.itemId === 'ListViewDeSequenciaDeOperacaoPorDocumento' ||
        grid.itemid === 'ListViewDeSequenciaDeOperacaoPorDocumento' ||
        (typeof grid.isXType === 'function' && grid.isXType('ListViewDeSequenciaDeOperacaoPorDocumento'));

    configurarInterceptacaoOnProxyLoadSequencia(store, ehPorDocGrid, false);

    if (!grid._agListaReconfHooked && typeof grid.on === 'function') {
        grid.on('reconfigure', function() {
            configurarListViewSequenciaDeOperacao(grid);
        });
        grid._agListaReconfHooked = true;
    }

    var pt = typeof grid.down === 'function' ? grid.down('pagingtoolbar') : null;
    if (pt && typeof pt.doRefresh === 'function' && !pt._agSeqRefreshHooked) {
        var origDoRefresh = pt.doRefresh;
        pt.doRefresh = function() {
            var stAtual = typeof grid.getStore === 'function' ? grid.getStore() : grid.store;
            if (stAtual) {
                var ehPorDocRef = isStoreListaSequenciaPorDocumento(stAtual) || ehPorDocGrid;
                var recsRef = (stAtual.data && stAtual.data.items)
                    ? stAtual.data.items
                    : (typeof stAtual.getRange === 'function' ? stAtual.getRange() : []);
                for (var r = 0; r < recsRef.length; r++) {
                    var recR = recsRef[r];
                    var rawIdR = recR && (typeof recR.get === 'function' ? recR.get('ID') : (recR.data && recR.data.ID));
                    if (rawIdR !== undefined && rawIdR !== null && String(rawIdR).trim() !== '') {
                        invalidarCacheOperacoesAtivasLista(rawIdR, ehPorDocRef);
                    }
                }
            }
            return origDoRefresh.apply(this, arguments);
        };
        pt._agSeqRefreshHooked = true;
    }

    if (!store._agSeqOnProxyLoadHooked && !store._agListaSeqAtivasHooked && typeof store.on === 'function') {
        store.on('load', function() {
            atualizarOperacoesAtivasNaListaSequencia(grid);
        });
        store._agListaSeqAtivasHooked = true;
    }

    var count = typeof store.getCount === 'function'
        ? store.getCount()
        : ((store.data && store.data.items) ? store.data.items.length : 0);
    if (count > 0 && !grid._agListaSeqAtivasInicializado && !store._agSeqUltimaCargaEnriquecida) {
        grid._agListaSeqAtivasInicializado = true;
        atualizarOperacoesAtivasNaListaSequencia(grid);
    }
}

function configurarListViewsSequenciaDeOperacao() {
    if (!window.Ext || !window.Ext.ComponentQuery) return;
    try {
        var grids = window.Ext.ComponentQuery.query('ListViewDeSequenciaDeOperacao, ListViewDeSequenciaDeOperacaoPorDocumento') || [];
        for (var i = 0; i < grids.length; i++) {
            configurarListViewSequenciaDeOperacao(grids[i]);
        }
    } catch (e) {}
}

function ehJanelaCopiarSequencia(win) {
    if (!win || win.isDestroyed || typeof win.down !== 'function') return false;
    return Boolean(win.down('[itemid=txtidRefProdutoDestino]'));
}

function configurarJanelaCopiarSequencia(win) {
    if (!win || win.isDestroyed || win._agCopiarSemInativosConfigurada) return;
    var txtDestino = win.down ? win.down('[itemid=txtidRefProdutoDestino]') : null;
    if (!txtDestino) return;

    var btnCopiar = win.down ? win.down('button[text=Copiar]') : null;
    if (!btnCopiar && typeof win.query === 'function') {
        var btns = win.query('button') || [];
        for (var i = 0; i < btns.length; i++) {
            if (btns[i] && btns[i].text && btns[i].text.trim() === 'Copiar') {
                btnCopiar = btns[i];
                break;
            }
        }
    }
    if (!btnCopiar || typeof btnCopiar.handler !== 'function' || btnCopiar._agCopiarWrapped) return;

    win._agCopiarSemInativosConfigurada = true;
    var origCopiarHandler = btnCopiar.handler;
    btnCopiar.handler = function() {
        try {
            var destRaw = typeof txtDestino.getValue === 'function' ? txtDestino.getValue() : (txtDestino.value || '');
            var destStr = String(destRaw || '').trim();
            var partesDest = destStr.split('.');
            var idProdutoDestino = (partesDest[0] || '').trim();
            var idRefDestino = (partesDest[1] || '').trim();

            var ctxOrigem = obterContextoGridOperacoesSequencia(null);
            var codigosInativosOrigem = [];
            if (ctxOrigem && ctxOrigem.modelData && Array.isArray(ctxOrigem.modelData.Operacoes)) {
                ctxOrigem.modelData.Operacoes.forEach(function(op) {
                    if (op && (op.EhCabecalho === true || op.EhCabecalho == 1) && op.Status == 2) {
                        var cod = String(op.CodigoDaOperacaoInterno || op.CodigoDaOperacao || '').trim();
                        if (cod && codigosInativosOrigem.indexOf(cod) === -1) {
                            codigosInativosOrigem.push(cod);
                        }
                    }
                });
            }

            window._agAguardandoPosCopiaSequencia = {
                ts: Date.now(),
                idProdutoDestino: idProdutoDestino,
                idRefDestino: idRefDestino,
                codigosInativosOrigem: codigosInativosOrigem
            };
        } catch (e) {}
        return origCopiarHandler.apply(this, arguments);
    };
    btnCopiar._agCopiarWrapped = true;
}

function configurarJanelasCopiarSequencia() {
    if (!window.Ext || !window.Ext.ComponentQuery) return;
    try {
        var janelas = window.Ext.ComponentQuery.query('window') || [];
        for (var i = 0; i < janelas.length; i++) {
            var w = janelas[i];
            if (w && !w.isDestroyed && !w._agCopiarSemInativosConfigurada && ehJanelaCopiarSequencia(w)) {
                configurarJanelaCopiarSequencia(w);
            }
        }
    } catch (e) {}
}

function ehJanelaOperacoesAnteriores(win) {
    if (!win || win.isDestroyed || typeof win.down !== 'function') return false;
    return Boolean(
        win.down('[itemid=txtOperacoesAnteriores]') ||
        win.down('[itemid=txtOperacoesAnterioresPorDocumento]')
    );
}

function configurarJanelaOperacoesAnteriores(win) {
    if (!win || win.isDestroyed || win._agDepModalConfigurada) return;
    if (typeof win.down !== 'function') return;

    var txtDeps = win.down('[itemid=txtOperacoesAnteriores]') || win.down('[itemid=txtOperacoesAnterioresPorDocumento]');
    if (!txtDeps) return;

    var cbo = win.down('[itemid=cboOperacao]') || win.down('[itemid=cboOperacaoPorDocumento]');
    var btnAdd = win.down('[itemid=btnAdiciona]') || win.down('[itemid=btnAdicionaPorDocumento]');
    var btnRem = win.down('[itemid=btnRemoveAnterior]') || win.down('[itemid=btnRemoveAnteriorPorDocumento]');
    var form = win.down('form') || win.down('formularioPadrao');
    var btnSalvar = win.down('button[text=Salvar]');
    if (!btnSalvar && typeof win.query === 'function') {
        var btns = win.query('button') || [];
        for (var bi = 0; bi < btns.length; bi++) {
            if (btns[bi] && btns[bi].text && btns[bi].text.trim() === 'Salvar') {
                btnSalvar = btns[bi];
                break;
            }
        }
    }

    win._agDepModalConfigurada = true;

    function obterValorDeps() {
        if (typeof txtDeps.getValue === 'function') return txtDeps.getValue();
        return txtDeps.value || '';
    }

    var codigosValidosMap = {};
    var descricoesMap = {};
    var cboStore = (cbo && typeof cbo.getStore === 'function') ? cbo.getStore() : null;
    var registrosCombo = [];
    if (cboStore) {
        if (cboStore.data && cboStore.data.items) {
            registrosCombo = cboStore.data.items;
        } else if (typeof cboStore.getRange === 'function') {
            registrosCombo = cboStore.getRange();
        }
    }
    registrosCombo.forEach(function(rec) {
        if (!rec) return;
        var idVal = typeof rec.get === 'function' ? rec.get('Id') : (rec.data ? rec.data.Id : rec.Id);
        var descVal = typeof rec.get === 'function' ? rec.get('Descricao') : (rec.data ? rec.data.Descricao : rec.Descricao);
        var idStr = (idVal === null || idVal === undefined) ? '' : String(idVal).trim();
        if (idStr) {
            codigosValidosMap[idStr] = true;
            descricoesMap[idStr] = String(descVal || idStr).trim();
        }
    });

    // Injeta dependencias orfas (operacoes excluidas) no combobox para permitir remocao nativa
    var depsIniciais = parsearDependenciasOperacao(obterValorDeps());
    if (cboStore && typeof cboStore.add === 'function') {
        depsIniciais.forEach(function(cod) {
            if (!codigosValidosMap[cod]) {
                cboStore.add({ Id: cod, Descricao: cod + ' - (Operação excluída)' });
            }
        });
    }

    var chipsCmp = null;
    function renderizarChipsDeps() {
        if (!chipsCmp || chipsCmp.isDestroyed || !chipsCmp.rendered || !chipsCmp.getEl || !chipsCmp.getEl()) return;
        var dom = chipsCmp.getEl().dom;
        if (!dom) return;

        var lista = parsearDependenciasOperacao(obterValorDeps());
        var temOrfa = lista.some(function(c) { return !codigosValidosMap[c]; });
        var html = [];
        html.push('<div class="ag-dep-chips-box">');
        html.push('<div class="ag-dep-chips-list">');
        if (lista.length === 0) {
            html.push('<span class="ag-dep-empty">Nenhuma operacao anterior selecionada.</span>');
        } else {
            lista.forEach(function(cod) {
                var isOrfa = !codigosValidosMap[cod];
                var label = isOrfa ? (cod + ' (excluida)') : (descricoesMap[cod] || cod);
                html.push(
                    '<span class="ag-dep-chip' + (isOrfa ? ' ag-dep-chip-orfa' : '') + '" data-dep-cod="' + htmlEncodeSeguro(cod) + '">' +
                    htmlEncodeSeguro(label) +
                    ' <button type="button" class="ag-dep-chip-x" data-action="remover-chip" data-dep-cod="' + htmlEncodeSeguro(cod) + '" title="Remover dependencia ' + htmlEncodeSeguro(cod) + '">x</button>' +
                    '</span>'
                );
            });
        }
        html.push('</div>');

        if (temOrfa || lista.length > 0) {
            html.push('<div class="ag-dep-actions">');
            if (temOrfa) {
                html.push('<button type="button" class="ag-dep-action-btn" data-action="remover-orfas">Remover excluidas</button>');
            }
            if (lista.length > 0) {
                html.push('<button type="button" class="ag-dep-action-btn" data-action="limpar-todas">Limpar todas</button>');
            }
            html.push('</div>');
        }
        html.push('</div>');
        dom.innerHTML = html.join('');
    }

    function aplicarValorDeps(novoValor) {
        var norm = serializarDependenciasOperacao(novoValor);
        if (typeof txtDeps.setValue === 'function') {
            txtDeps.setValue(norm);
        }
        txtDeps.value = norm;
        renderizarChipsDeps();
    }

    // Normaliza imediatamente dependencias antigas sem virgula (ex: "10001" -> "10001,")
    aplicarValorDeps(depsIniciais);

    // Intercepta cliques nativos de Adicionar e Remover para evitar o bug de concatenacao/replace do ERP
    if (btnAdd && typeof btnAdd.fireEvent === 'function' && !btnAdd._agDepClickIntercepted) {
        var origFireAdd = btnAdd.fireEvent;
        btnAdd.fireEvent = function(evName) {
            if (evName === 'click') {
                var valAdd = cbo ? (typeof cbo.getValue === 'function' ? cbo.getValue() : cbo.value) : '';
                aplicarValorDeps(adicionarDependenciaOperacao(obterValorDeps(), valAdd));
                return true;
            }
            return origFireAdd.apply(this, arguments);
        };
        btnAdd._agDepClickIntercepted = true;
    }

    if (btnRem && typeof btnRem.fireEvent === 'function' && !btnRem._agDepClickIntercepted) {
        var origFireRem = btnRem.fireEvent;
        btnRem.fireEvent = function(evName) {
            if (evName === 'click') {
                var valRem = cbo ? (typeof cbo.getValue === 'function' ? cbo.getValue() : cbo.value) : '';
                aplicarValorDeps(removerDependenciaOperacao(obterValorDeps(), valRem));
                return true;
            }
            return origFireRem.apply(this, arguments);
        };
        btnRem._agDepClickIntercepted = true;
    }

    // Redimensiona janela e adiciona container de chips clicaveis
    try {
        if (typeof win.setSize === 'function') win.setSize(460, 245);
        if (typeof win.center === 'function') win.center();
    } catch (e) {}

    if (form && typeof form.add === 'function' && window.Ext && typeof window.Ext.create === 'function') {
        chipsCmp = form.down ? form.down('#agDepChipsContainer') : null;
        if (!chipsCmp) {
            chipsCmp = Ext.create('Ext.Component', {
                itemId: 'agDepChipsContainer',
                anchor: '100%',
                html: ''
            });
            form.add(chipsCmp);
            if (typeof form.updateLayout === 'function') form.updateLayout();
        }

        function vincularEventosChips() {
            if (!chipsCmp || chipsCmp.isDestroyed || !chipsCmp.rendered || !chipsCmp.getEl || !chipsCmp.getEl()) return;
            var dom = chipsCmp.getEl().dom;
            if (!dom || dom._agDepChipsEventsBound) return;
            dom.addEventListener('click', function(ev) {
                var alvo = ev.target;
                if (!alvo || !alvo.getAttribute) return;
                var acao = alvo.getAttribute('data-action');
                if (acao === 'remover-chip') {
                    var cod = alvo.getAttribute('data-dep-cod');
                    aplicarValorDeps(removerDependenciaOperacao(obterValorDeps(), cod));
                } else if (acao === 'remover-orfas') {
                    aplicarValorDeps(removerDependenciasOrfasOperacao(obterValorDeps(), codigosValidosMap));
                } else if (acao === 'limpar-todas') {
                    aplicarValorDeps('');
                }
            });
            dom._agDepChipsEventsBound = true;
        }

        if (chipsCmp.rendered) {
            vincularEventosChips();
            renderizarChipsDeps();
        } else if (typeof chipsCmp.on === 'function') {
            chipsCmp.on('afterrender', function() {
                vincularEventosChips();
                renderizarChipsDeps();
            });
        }
    }

    if (btnSalvar && typeof btnSalvar.handler === 'function' && !btnSalvar._agDepSalvarWrapped) {
        var origSalvar = btnSalvar.handler;
        btnSalvar.handler = function() {
            aplicarValorDeps(obterValorDeps());
            return origSalvar.apply(this, arguments);
        };
        btnSalvar._agDepSalvarWrapped = true;
    }
}

function configurarJanelasOperacoesAnteriores() {
    if (!window.Ext || !window.Ext.ComponentQuery) return;
    try {
        var janelas = window.Ext.ComponentQuery.query('window') || [];
        for (var i = 0; i < janelas.length; i++) {
            var w = janelas[i];
            if (w && !w.isDestroyed && !w._agDepModalConfigurada && ehJanelaOperacoesAnteriores(w)) {
                configurarJanelaOperacoesAnteriores(w);
            }
        }
    } catch (e) {}
}

function obterContextoGridOperacoesSequencia(win) {
    if (!window.Ext || !window.Ext.ComponentQuery) return null;
    try {
        var isDoc = Boolean(win && win.down && win.down('[itemid=lkPostoTrabalhoDoc]'));
        var gridItemId = isDoc ? 'listaDeOperacoesItemPorDocumento' : 'listaDeOperacoesItem';
        var grids = window.Ext.ComponentQuery.query('[itemid=' + gridItemId + ']') || [];
        var gridAlvo = null;
        for (var i = 0; i < grids.length; i++) {
            var g = grids[i];
            if (!g || g.isDestroyed) continue;
            if (!gridAlvo) gridAlvo = g;
            if (typeof g.isVisible === 'function' && g.isVisible(true)) {
                gridAlvo = g;
                break;
            }
        }
        if (!gridAlvo) return null;

        var curr = gridAlvo;
        for (var step = 0; step < 8 && curr; step++) {
            if (curr.config && curr.config.model && curr.config.model.data) {
                return { grid: gridAlvo, modelData: curr.config.model.data };
            }
            curr = typeof curr.up === 'function' ? curr.up() : null;
        }
        return { grid: gridAlvo, modelData: null };
    } catch (e) {}
    return null;
}

function configurarAutoDependenciaNovaOperacao(win, lkPosto) {
    if (!win || win.isDestroyed || !lkPosto) return;
    var btnSalvar = win.down ? win.down('button[text=Salvar]') : null;
    if (!btnSalvar && typeof win.query === 'function') {
        var btns = win.query('button') || [];
        for (var i = 0; i < btns.length; i++) {
            if (btns[i] && btns[i].text && btns[i].text.trim() === 'Salvar') {
                btnSalvar = btns[i];
                break;
            }
        }
    }
    if (!btnSalvar || typeof btnSalvar.handler !== 'function' || btnSalvar._agAutoDepWrapped) return;

    var origSalvarHandler = btnSalvar.handler;
    btnSalvar.handler = function() {
        var codPosto = extrairCodigoPostoDeLookup(lkPosto);
        var ctx = obterContextoGridOperacoesSequencia(win);
        var codigosAntes = {};
        if (ctx && ctx.modelData && Array.isArray(ctx.modelData.Operacoes)) {
            ctx.modelData.Operacoes.forEach(function(op) {
                if (op && (op.EhCabecalho === true || op.EhCabecalho == 1)) {
                    var c = String(op.CodigoDaOperacaoInterno || op.CodigoDaOperacao || '').trim();
                    if (c) codigosAntes[c] = true;
                }
            });
        }

        var ret = origSalvarHandler.apply(this, arguments);

        try {
            var opsDepois = (ctx && ctx.modelData && Array.isArray(ctx.modelData.Operacoes))
                ? ctx.modelData.Operacoes
                : [];
            var novaOp = null;
            for (var k = 0; k < opsDepois.length; k++) {
                var opCand = opsDepois[k];
                if (!opCand || !(opCand.EhCabecalho === true || opCand.EhCabecalho == 1)) continue;
                var codCand = String(opCand.CodigoDaOperacaoInterno || opCand.CodigoDaOperacao || '').trim();
                if (codCand && !codigosAntes[codCand]) {
                    novaOp = opCand;
                    break;
                }
            }

            if (novaOp) {
                novaOp._agNovaNaoSalva = true;
            }
            if (novaOp && !String(novaOp.OperacoesAnteriores || '').trim()) {
                var depAuto = calcularDependenciaAutomaticaOperacao(novaOp, opsDepois, codPosto);
                if (depAuto) {
                    novaOp.OperacoesAnteriores = depAuto;
                    var store = (ctx.grid && typeof ctx.grid.getStore === 'function') ? ctx.grid.getStore() : null;
                    if (store) {
                        var items = (store.data && store.data.items) ? store.data.items : (typeof store.getRange === 'function' ? store.getRange() : []);
                        for (var r = 0; r < items.length; r++) {
                            var rec = items[r];
                            if (!rec || !rec.data) continue;
                            if (rec.data.ID === novaOp.ID || (
                                (rec.data.EhCabecalho === true || rec.data.EhCabecalho == 1) &&
                                String(rec.data.CodigoDaOperacaoInterno || '').trim() === String(novaOp.CodigoDaOperacaoInterno || '').trim()
                            )) {
                                rec.data.OperacoesAnteriores = depAuto;
                                break;
                            }
                        }
                    }
                    var view = (ctx.grid && typeof ctx.grid.getView === 'function') ? ctx.grid.getView() : null;
                    if (view && typeof view.refresh === 'function') {
                        view.refresh();
                    }
                }
            }
        } catch (e) {}

        return ret;
    };
    btnSalvar._agAutoDepWrapped = true;
}

// Varre janelas ativas para plugar a sincronização caso alguma já esteja aberta
function configurarJanelasNovaOperacao() {
    if (!window.Ext || !window.Ext.ComponentQuery) return;
    try {
        var janelas = window.Ext.ComponentQuery.query('window') || [];
        for (var i = 0; i < janelas.length; i++) {
            var w = janelas[i];
            if (w && !w.isDestroyed) {
                var lk = w.down('[itemid=lkPostoTrabalho]') || w.down('[itemid=lkPostoTrabalhoDoc]') || w.down('LookupDePostoDeTrabalho') || w.down('[name=postoTrabalho]');
                if (lk) {
                    if (!w._agAutoDescricaoConfigurada) {
                        configurarJanelaNovaOperacao(w);
                    }
                    configurarAutoDependenciaNovaOperacao(w, lk);
                }
            }
        }
    } catch(e) {}
}

// Hook nos controllers de Sequência de Operações (padrão e por documento)
function hookControllersDeSequenciaDeOperacao() {
    if (!window.GMF || !window.GMF.controller || !window.GMF.controller.dominio || !window.GMF.controller.dominio.Estoque) return;
    var est = window.GMF.controller.dominio.Estoque;

    if (est.ControllerDeSequenciaDeOperacao && est.ControllerDeSequenciaDeOperacao.prototype) {
        var proto = est.ControllerDeSequenciaDeOperacao.prototype;
        if (proto.adicionarNovaOperacao && !proto.adicionarNovaOperacao._agAutoDescricao) {
            var origAdd = proto.adicionarNovaOperacao;
            proto.adicionarNovaOperacao = function() {
                var ret = origAdd.apply(this, arguments);
                setTimeout(configurarJanelasNovaOperacao, 10);
                setTimeout(configurarJanelasNovaOperacao, 40);
                setTimeout(configurarJanelasNovaOperacao, 150);
                setTimeout(configurarJanelasNovaOperacao, 400);
                return ret;
            };
            proto.adicionarNovaOperacao._agAutoDescricao = true;
        }
    }

    if (est.ControllerDeSequenciaDeOperacaoPorDocumento && est.ControllerDeSequenciaDeOperacaoPorDocumento.prototype) {
        var protoDoc = est.ControllerDeSequenciaDeOperacaoPorDocumento.prototype;
        if (protoDoc.adicionarNovaOperacao && !protoDoc.adicionarNovaOperacao._agAutoDescricao) {
            var origAddDoc = protoDoc.adicionarNovaOperacao;
            protoDoc.adicionarNovaOperacao = function() {
                var ret = origAddDoc.apply(this, arguments);
                setTimeout(configurarJanelasNovaOperacao, 10);
                setTimeout(configurarJanelasNovaOperacao, 40);
                setTimeout(configurarJanelasNovaOperacao, 150);
                setTimeout(configurarJanelasNovaOperacao, 400);
                return ret;
            };
            protoDoc.adicionarNovaOperacao._agAutoDescricao = true;
        }
    }

    // Hook no grid ListViewDeOperacoesEItensDaSequencia para injetar o botao "Corrigir Dependências"
    if (window.GMF && window.GMF.view && window.GMF.view.dominio && window.GMF.view.dominio.Estoque &&
        window.GMF.view.dominio.Estoque.SequenciaDeOperacao &&
        window.GMF.view.dominio.Estoque.SequenciaDeOperacao.ListViewDeOperacoesEItensDaSequencia &&
        window.GMF.view.dominio.Estoque.SequenciaDeOperacao.ListViewDeOperacoesEItensDaSequencia.prototype) {
        var seqGridProto = window.GMF.view.dominio.Estoque.SequenciaDeOperacao.ListViewDeOperacoesEItensDaSequencia.prototype;
        if (!seqGridProto._agSeqGridHooked) {
            var origSeqInit = seqGridProto.initComponent;
            seqGridProto.initComponent = function() {
                var ret = origSeqInit.apply(this, arguments);
                this.on('afterrender', function() {
                    configurarGridOperacoesSequencia(this);
                    var me = this;
                    setTimeout(function() { configurarGridOperacoesSequencia(me); }, 80);
                });
                return ret;
            };
            seqGridProto._agSeqGridHooked = true;
        }
    }

    // Hook no DTODeProdutoSequenciaOperacao.load para remover inativos automaticamente apos Copiar
    if (window.GMF && window.GMF.model && window.GMF.model.DTO && window.GMF.model.DTO.Estoque &&
        window.GMF.model.DTO.Estoque.DTODeProdutoSequenciaOperacao &&
        typeof window.GMF.model.DTO.Estoque.DTODeProdutoSequenciaOperacao.load === 'function' &&
        !window.GMF.model.DTO.Estoque.DTODeProdutoSequenciaOperacao._agPosCopiaLoadHooked) {
        var dtoSeq = window.GMF.model.DTO.Estoque.DTODeProdutoSequenciaOperacao;
        var origLoad = dtoSeq.load;
        dtoSeq.load = function(id, cfg) {
            var info = window._agAguardandoPosCopiaSequencia;
            if (info && (Date.now() - info.ts < 180000) && cfg && typeof cfg.success === 'function') {
                var origSuccess = cfg.success;
                var origScope = cfg.scope || this;
                var novoCfg = Object.assign({}, cfg);
                novoCfg.success = function(model, loadOp) {
                    var infoAtual = window._agAguardandoPosCopiaSequencia;
                    var prodLoaded = (model && model.data && model.data.IdDoProduto !== undefined && model.data.IdDoProduto !== null)
                        ? String(model.data.IdDoProduto).trim().toUpperCase()
                        : '';
                    var refLoaded = (model && model.data && model.data.IdDaReferencia !== undefined && model.data.IdDaReferencia !== null)
                        ? String(model.data.IdDaReferencia).trim().toUpperCase()
                        : '';
                    var prodAlvo = infoAtual ? String(infoAtual.idProdutoDestino || '').trim().toUpperCase() : '';
                    var refAlvo = infoAtual ? String(infoAtual.idRefDestino || '').trim().toUpperCase() : '';

                    var corresponde = Boolean(
                        infoAtual &&
                        prodAlvo &&
                        prodLoaded === prodAlvo &&
                        (!refAlvo || !refLoaded || refLoaded === refAlvo)
                    );

                    if (!corresponde) {
                        return origSuccess.apply(origScope, arguments);
                    }

                    window._agAguardandoPosCopiaSequencia = null;
                    var res = removerOperacoesInativasDaSequencia(model.data.Operacoes, infoAtual.codigosInativosOrigem);
                    if (res.linhasRemovidas <= 0) {
                        return origSuccess.apply(origScope, arguments);
                    }

                    res.operacoes.forEach(function(op) {
                        if (op) op.CodigoDaOperacao = op.CodigoDaOperacaoInterno;
                    });
                    model.data.Operacoes = res.operacoes;
                    if (typeof model.Operacoes === 'function') {
                        try {
                            var assocStore = model.Operacoes();
                            if (assocStore && typeof assocStore.loadData === 'function') {
                                assocStore.loadData(res.operacoes);
                            }
                        } catch (e) {}
                    }

                    var qtdMsg = res.cabecalhosRemovidos > 0 ? res.cabecalhosRemovidos : res.linhasRemovidas;
                    window._agUltimoAvisoCopiaSemInativos = {
                        ts: Date.now(),
                        idProduto: model.data.IdDoProduto,
                        msg: 'Copia concluida: ' + qtdMsg + (qtdMsg === 1 ? ' operacao inativa ignorada.' : ' operacoes inativas ignoradas.')
                    };

                    if (typeof model.save === 'function') {
                        model.save({
                            timeout: 600000,
                            callback: function(savedModel, saveOp, ok) {
                                var finalModel = (ok && savedModel) ? savedModel : model;
                                if (finalModel && finalModel.data && finalModel.data.ID !== undefined && finalModel.data.ID !== null && String(finalModel.data.ID).trim() !== '') {
                                    atualizarCacheOperacoesAtivasPorItem(finalModel.data.ID, res.operacoes, false, finalModel.data);
                                } else if (finalModel && finalModel.data && finalModel.data.IdDoProduto !== undefined && finalModel.data.IdDoProduto !== null && String(finalModel.data.IdDoProduto).trim() !== '') {
                                    invalidarCacheOperacoesAtivasPorProduto(finalModel.data.IdDoProduto, finalModel.data.IdDaReferencia, finalModel.data.OpcaoPcp, finalModel.data.IDDoDocumento);
                                }
                                if (finalModel && finalModel.data && (!Array.isArray(finalModel.data.Operacoes) || (finalModel.data.Operacoes.length === 0 && res.operacoes.length > 0))) {
                                    finalModel.data.Operacoes = res.operacoes;
                                }
                                origSuccess.call(origScope, finalModel, loadOp);
                            }
                        });
                        return;
                    }
                    return origSuccess.call(origScope, model, loadOp);
                };
                return origLoad.call(this, id, novoCfg);
            }
            return origLoad.apply(this, arguments);
        };
        dtoSeq._agPosCopiaLoadHooked = true;
    }

    // Hook nas listagens ListViewDeSequenciaDeOperacao e ListViewDeSequenciaDeOperacaoPorDocumento
    // para exibir somente operacoes ativas na coluna "Operações"
    if (window.GMF && window.GMF.view && window.GMF.view.dominio && window.GMF.view.dominio.Estoque) {
        var estViews = window.GMF.view.dominio.Estoque;
        var listaProtos = [
            estViews.SequenciaDeOperacao && estViews.SequenciaDeOperacao.ListViewDeSequenciaDeOperacao && estViews.SequenciaDeOperacao.ListViewDeSequenciaDeOperacao.prototype,
            estViews.SequenciaDeOperacaoPorDocumento && estViews.SequenciaDeOperacaoPorDocumento.ListViewDeSequenciaDeOperacaoPorDocumento && estViews.SequenciaDeOperacaoPorDocumento.ListViewDeSequenciaDeOperacaoPorDocumento.prototype
        ];
        listaProtos.forEach(function(lp) {
            if (!lp || lp._agListaAtivasGridHooked) return;
            var origListaInit = lp.initComponent;
            lp.initComponent = function() {
                var origCallParent = this.callParent;
                this.callParent = function() {
                    if (Array.isArray(this.columns)) {
                        this.columns = transformarColunasListaSequencia(this.columns);
                        this._agListaColunasAjustadas = true;
                    }
                    return origCallParent ? origCallParent.apply(this, arguments) : undefined;
                };
                var ret;
                try {
                    ret = origListaInit.apply(this, arguments);
                } finally {
                    this.callParent = origCallParent;
                }
                configurarListViewSequenciaDeOperacao(this);
                this.on('afterrender', function() {
                    configurarListViewSequenciaDeOperacao(this);
                });
                return ret;
            };
            lp._agListaAtivasGridHooked = true;
        });
    }

    // Hook nos prototipos das stores de Sequencia de Operacoes para enriquecer antes da primeira pintura
    if (window.GMF && window.GMF.store && window.GMF.store.dominio && window.GMF.store.dominio.Estoque) {
        var estStores = window.GMF.store.dominio.Estoque;
        if (estStores.StoreDeSequenciaDeOperacao && estStores.StoreDeSequenciaDeOperacao.prototype) {
            configurarInterceptacaoOnProxyLoadSequencia(estStores.StoreDeSequenciaDeOperacao.prototype, false, true);
        }
        if (estStores.StoreDeSequenciaDeOperacaoPorDocumento && estStores.StoreDeSequenciaDeOperacaoPorDocumento.prototype) {
            configurarInterceptacaoOnProxyLoadSequencia(estStores.StoreDeSequenciaDeOperacaoPorDocumento.prototype, true, true);
        }
    }

    // Hook em GeradorDeComandosBase para manter a pagina atual na Lista de Sequencias de Operacoes
    if (window.GMF && window.GMF.framework && window.GMF.framework.servico &&
        window.GMF.framework.servico.GeradorDeComandosBase &&
        window.GMF.framework.servico.GeradorDeComandosBase.prototype) {
        var cmdBaseProto = window.GMF.framework.servico.GeradorDeComandosBase.prototype;
        if (typeof cmdBaseProto.recarregarStore === 'function' && !cmdBaseProto._agSeqRecarregarPaginaHooked) {
            var origRecarregarStore = cmdBaseProto.recarregarStore;
            cmdBaseProto._agOrigRecarregarStore = origRecarregarStore;
            cmdBaseProto.recarregarStore = function(b) {
                if (recarregarStoreMantendoPaginaSequencia(b)) return;
                return origRecarregarStore.apply(this, arguments);
            };
            cmdBaseProto._agSeqRecarregarPaginaHooked = true;
        }
        if (typeof cmdBaseProto.executarGrupoDeAcoes === 'function' && !cmdBaseProto._agSeqExecGrupoHooked) {
            var origExecGrupo = cmdBaseProto.executarGrupoDeAcoes;
            cmdBaseProto.executarGrupoDeAcoes = function(b, f) {
                var origRef = cmdBaseProto._agOrigRecarregarStore;
                if (origRef && b && b.comando && b.comando.funcoes && isStoreListaSequenciaOperacao(b.store)) {
                    if (Array.isArray(b.comando.funcoes)) {
                        var funcoesAjustadas = b.comando.funcoes.map(function(fn) {
                            return fn === origRef ? recarregarStoreMantendoPaginaSequencia : fn;
                        });
                        var novoB = Object.assign({}, b, {
                            comando: Object.assign({}, b.comando, { funcoes: funcoesAjustadas })
                        });
                        return origExecGrupo.call(this, novoB, f);
                    } else if (b.comando.funcoes === origRef) {
                        var novoBSingle = Object.assign({}, b, {
                            comando: Object.assign({}, b.comando, { funcoes: recarregarStoreMantendoPaginaSequencia })
                        });
                        return origExecGrupo.call(this, novoBSingle, f);
                    }
                }
                return origExecGrupo.apply(this, arguments);
            };
            cmdBaseProto._agSeqExecGrupoHooked = true;
        }
    }

    // Atualizacao/invalidacao cirurgica de cache quando qualquer operacao de SequenciaDeOperacao concluir no servidor
    if (window.Ext && window.Ext.Ajax && typeof window.Ext.Ajax.on === 'function' && !window.Ext.Ajax._agCacheSeqInvalidHooked) {
        window.Ext.Ajax.on('requestcomplete', function(conn, resp, opts) {
            var u = (opts && opts.url) ? String(opts.url) : '';
            var match = u.match(/SequenciaDeOperacao(PorDocumento)?\/(Editar|Novo|ExcluirTodasOperacoesDoItem|Excluir|Copiar|AtivarOuInativarOperacao)/i);
            if (!match) return;
            var ehPorDocReq = Boolean(match[1]);
            var acao = String(match[2] || '').toLowerCase();

            var respJson = null;
            try {
                if (resp && resp.responseText) {
                    respJson = window.Ext.decode ? window.Ext.decode(resp.responseText) : JSON.parse(resp.responseText);
                }
            } catch (e) {}

            var reqObj = null;
            try {
                if (opts && opts.jsonData && typeof opts.jsonData === 'object') {
                    reqObj = opts.jsonData;
                } else if (opts && typeof opts.jsonData === 'string') {
                    reqObj = window.Ext.decode ? window.Ext.decode(opts.jsonData) : JSON.parse(opts.jsonData);
                } else if (opts && typeof opts.params === 'string' && opts.params.trim().charAt(0) === '{') {
                    reqObj = window.Ext.decode ? window.Ext.decode(opts.params) : JSON.parse(opts.params);
                } else if (opts && opts.params && typeof opts.params === 'object') {
                    reqObj = opts.params;
                }
            } catch (e) {}

            if (acao === 'editar' || acao === 'novo') {
                var ent = respJson && (respJson.Entidade || respJson.entidade);
                var src = ent || reqObj || {};
                var idEd = obterValorNaoVazio(ent && ent.ID, reqObj && reqObj.ID, '');
                var opsEd = (ent && Array.isArray(ent.Operacoes)) ? ent.Operacoes : (reqObj && Array.isArray(reqObj.Operacoes) ? reqObj.Operacoes : null);
                if (String(idEd).trim() !== '' && opsEd) {
                    atualizarCacheOperacoesAtivasPorItem(idEd, opsEd, ehPorDocReq, src);
                    return;
                }
                if (String(idEd).trim() !== '') {
                    invalidarCacheOperacoesAtivasLista(idEd, ehPorDocReq);
                    return;
                }
                var prodEd = obterValorNaoVazio(src.IdDoProduto, src.idProduto, '');
                if (String(prodEd).trim() !== '') {
                    invalidarCacheOperacoesAtivasPorProduto(
                        prodEd,
                        obterValorNaoVazio(src.IdDaReferencia, src.idReferencia, ''),
                        obterValorNaoVazio(src.OpcaoPcp, src.opcaoPcp, ''),
                        obterValorNaoVazio(src.IDDoDocumento, src.idDoDocumento, '')
                    );
                    return;
                }
                invalidarCacheOperacoesAtivasLista();
                return;
            }

            if (acao === 'ativarouinativaroperacao' || acao === 'excluirtodasoperacoesdoitem') {
                var p = (opts && opts.params && typeof opts.params === 'object') ? opts.params : (reqObj || {});
                var prodOp = obterValorNaoVazio(p.idProduto, p.IdDoProduto, '');
                if (String(prodOp).trim() !== '') {
                    invalidarCacheOperacoesAtivasPorProduto(
                        prodOp,
                        obterValorNaoVazio(p.idReferencia, p.IdDaReferencia, ''),
                        obterValorNaoVazio(p.opcaoPcp, p.OpcaoPcp, ''),
                        obterValorNaoVazio(p.idDoDocumento, p.IDDoDocumento, '')
                    );
                    return;
                }
                invalidarCacheOperacoesAtivasLista();
                return;
            }

            if (acao === 'excluir') {
                var idExc = reqObj ? obterValorNaoVazio(reqObj.ID, reqObj.id, '') : '';
                if (String(idExc).trim() !== '') {
                    invalidarCacheOperacoesAtivasLista(idExc, ehPorDocReq);
                    return;
                }
                invalidarCacheOperacoesAtivasLista();
                return;
            }

            if (acao === 'copiar') {
                var idCop = respJson && respJson.idSequencia;
                if (idCop !== undefined && idCop !== null && String(idCop).trim() !== '') {
                    invalidarCacheOperacoesAtivasLista(idCop, ehPorDocReq);
                    return;
                }
                invalidarCacheOperacoesAtivasLista();
                return;
            }

            invalidarCacheOperacoesAtivasLista();
        });
        window.Ext.Ajax._agCacheSeqInvalidHooked = true;
    }

    // Hook em ServicoBase.salvar para salvamento em 2 etapas quando houver nova operacao com dependencia
    if (window.GMF && window.GMF.framework && window.GMF.framework.servico &&
        window.GMF.framework.servico.ServicoBase &&
        window.GMF.framework.servico.ServicoBase.prototype &&
        !window.GMF.framework.servico.ServicoBase.prototype._agSeqTwoPhaseSaveHooked) {
        var servProto = window.GMF.framework.servico.ServicoBase.prototype;
        var origSalvar = servProto.salvar;
        servProto.salvar = function(b) {
            var me = this;
            var origArgs = arguments;
            var model = b && b.model;
            var className = (model && model.$className) ? String(model.$className) : '';
            var ehSeqModel = className.indexOf('DTODeProdutoSequenciaOperacao') !== -1;

            if (ehSeqModel && model && !model.phantom && model.data && model.data.ID && Array.isArray(model.data.Operacoes)) {
                var opsModel = model.data.Operacoes;
                var prep = prepararSalvamentoDuasEtapasSequencia(opsModel);
                if (prep.precisaDuasEtapas) {
                    var gridAlvo = (b.formulario && typeof b.formulario.down === 'function')
                        ? (b.formulario.down('[itemid=listaDeOperacoesItem]') || b.formulario.down('[itemid=listaDeOperacoesItemPorDocumento]'))
                        : null;
                    var mask1 = (window.Ext && window.Ext.LoadMask && window.Ext.getBody)
                        ? new window.Ext.LoadMask(window.Ext.getBody(), { msg: 'Salvando novas operacoes...' })
                        : null;
                    if (mask1) mask1.show();

                    salvarModeloSequenciaOperacoes(
                        model,
                        opsModel,
                        gridAlvo,
                        function() {
                            if (mask1) mask1.hide();
                            restaurarDependenciasDuasEtapasSequencia(opsModel, prep.backup);
                            if (typeof model.Operacoes === 'function') {
                                try {
                                    var assocRestore = model.Operacoes();
                                    if (assocRestore && typeof assocRestore.loadData === 'function') {
                                        assocRestore.loadData(opsModel);
                                    }
                                } catch (e) {}
                            }
                            origSalvar.apply(me, origArgs);
                        },
                        function(errMsg) {
                            if (mask1) mask1.hide();
                            prep.backup.forEach(function(item) {
                                if (item && item.op) item.op.OperacoesAnteriores = item.antes;
                            });
                            if (window.Ext && window.Ext.Msg && typeof window.Ext.Msg.alert === 'function') {
                                window.Ext.Msg.alert('Sequência de Operações', errMsg);
                            }
                        }
                    );
                    return;
                }
            }
            return origSalvar.apply(this, arguments);
        };
        servProto._agSeqTwoPhaseSaveHooked = true;
    }
}

// Hook global no Ext.window.Window.prototype.show para capturar a abertura de modais instantaneamente
function ehJanelaLiberacaoControleProducao(win) {
    if (!win || win.isDestroyed) return false;
    var tit = (win.title || '').toString();
    if (tit.indexOf('Controle de Produ') === -1) return false;

    var dtFim = win.down ? (
        win.down('[name=txtDataPrevisaoFim]') || 
        win.down('[itemid=txtDataPrevisaoFim]') ||
        win.down('[emptyText="Previsão Final"]') ||
        win.down('datefieldGMF[fieldLabel*="Término"]')
    ) : null;

    if (!dtFim && Array.isArray(win.items)) {
        dtFim = win.items.find(function(it) {
            return it && (it.name === 'txtDataPrevisaoFim' || it.itemid === 'txtDataPrevisaoFim' || it.emptyText === 'Previsão Final');
        });
    }

    var btnAutorizar = win.down ? (
        win.down('button[text=Autorizar]') ||
        (win.query && win.query('button').find(function(b) { return b.text && b.text.trim() === 'Autorizar'; }))
    ) : null;

    if (!btnAutorizar && Array.isArray(win.buttons)) {
        btnAutorizar = win.buttons.find(function(b) {
            return b && b.text && b.text.trim() === 'Autorizar';
        });
    }

    return !!(dtFim && btnAutorizar);
}

// Configura as datas (Hoje e Hoje + 7 dias) e foco no botão "Autorizar" no modal "Controle de Produção"
function configurarJanelaLiberacaoControleProducao(win) {
    if (!win || win.isDestroyed) return;
    if (!ehJanelaLiberacaoControleProducao(win)) return;

    var dtInicio = win.down ? (
        win.down('[name=txtDataPrevisaoInicio]') || 
        win.down('[itemid=txtDataPrevisaoInicio]') || 
        win.down('[itemid=txtDataPrevisao]') ||
        win.down('[emptyText="Previsão Inicial"]') ||
        win.down('datefieldGMF[fieldLabel*="Início"]')
    ) : null;

    var dtFim = win.down ? (
        win.down('[name=txtDataPrevisaoFim]') || 
        win.down('[itemid=txtDataPrevisaoFim]') || 
        win.down('[emptyText="Previsão Final"]') ||
        win.down('datefieldGMF[fieldLabel*="Término"]')
    ) : null;

    var btnAutorizar = win.down ? (
        win.down('button[text=Autorizar]') ||
        (win.query && win.query('button').find(function(b) { return b.text && b.text.trim() === 'Autorizar'; }))
    ) : null;

    if (!dtFim || !btnAutorizar) return;

    // 1. Preenche as datas automaticamente se ainda não preenchidas nesta janela
    if (!win._agDatasPreenchidas) {
        var hoje = new Date();
        hoje.setHours(0, 0, 0, 0);

        var termino = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 7);
        termino.setHours(0, 0, 0, 0);

        var pad = function(n) { return n < 10 ? '0' + n : '' + n; };
        var strHoje = pad(hoje.getDate()) + '/' + pad(hoje.getMonth() + 1) + '/' + hoje.getFullYear();
        var strTermino = pad(termino.getDate()) + '/' + pad(termino.getMonth() + 1) + '/' + termino.getFullYear();

        if (dtInicio) {
            try {
                if (typeof dtInicio.setValue === 'function') dtInicio.setValue(hoje);
                if (typeof dtInicio.setRawValue === 'function') dtInicio.setRawValue(strHoje);
                if (dtInicio.inputEl && dtInicio.inputEl.dom) dtInicio.inputEl.dom.value = strHoje;
                if (typeof dtInicio.validate === 'function') dtInicio.validate();
            } catch(e) {}
        }

        try {
            if (typeof dtFim.setValue === 'function') dtFim.setValue(termino);
            if (typeof dtFim.setRawValue === 'function') dtFim.setRawValue(strTermino);
            if (dtFim.inputEl && dtFim.inputEl.dom) dtFim.inputEl.dom.value = strTermino;
            if (typeof dtFim.validate === 'function') dtFim.validate();
        } catch(e) {}

        win._agDatasPreenchidas = true;
    }

    // 2. Foco no botão Autorizar
    win.defaultFocus = btnAutorizar;

    function focarAutorizar() {
        if (!win || win.isDestroyed || !btnAutorizar || btnAutorizar.isDestroyed) return;
        try {
            if (typeof btnAutorizar.focus === 'function') {
                btnAutorizar.focus(false, 10);
            }
            if (btnAutorizar.btnEl && btnAutorizar.btnEl.dom) {
                btnAutorizar.btnEl.dom.focus();
            } else if (btnAutorizar.el && btnAutorizar.el.dom) {
                btnAutorizar.el.dom.focus();
            }
        } catch(e) {}
    }

    if (!win._agFocoAutorizarAplicado) {
        focarAutorizar();
        setTimeout(focarAutorizar, 20);
        setTimeout(focarAutorizar, 50);
        setTimeout(focarAutorizar, 100);
        setTimeout(focarAutorizar, 250);
        setTimeout(function() {
            focarAutorizar();
            win._agFocoAutorizarAplicado = true;
        }, 450);
    }

    // 3. Listener se o usuário apertar Enter no campo de data para navegar ao botão Autorizar
    if (!win._agEnterHooked) {
        var onDateSpecialKey = function(cmp, ev) {
            var k = ev && typeof ev.getKey === 'function' ? ev.getKey() : 0;
            if (k === 13 || (window.Ext && k === window.Ext.EventObject.ENTER)) {
                setTimeout(focarAutorizar, 10);
            }
        };
        if (dtInicio && typeof dtInicio.on === 'function') dtInicio.on('specialkey', onDateSpecialKey);
        if (dtFim && typeof dtFim.on === 'function') dtFim.on('specialkey', onDateSpecialKey);
        win._agEnterHooked = true;
    }

    // 4. Marcação de início de operação no clique de Autorizar para nunca sofrer cancelamento de reload
    if (btnAutorizar && !btnAutorizar._agHandlerProtegido && typeof btnAutorizar.handler === 'function') {
        var origBtnHandler = btnAutorizar.handler;
        btnAutorizar.handler = function() {
            window.__ERP_EM_OPERACAO_PRODUCAO = Date.now();
            window.__ERP_ULTIMO_ACAO_EXECUTAR = Date.now();
            ultimoMomentoUsuario = Date.now();
            try {
                sessionStorage.setItem('ULTIMO_CLIQUE_MANUAL', String(Date.now()));
            } catch(e) {}
            return origBtnHandler.apply(this, arguments);
        };
        btnAutorizar._agHandlerProtegido = true;
    }
}

// Varre janelas ativas para plugar liberação com datas automáticas
function configurarJanelasLiberacaoControleProducao() {
    if (!window.Ext || !window.Ext.ComponentQuery) return;
    try {
        var janelas = window.Ext.ComponentQuery.query('window') || [];
        for (var i = 0; i < janelas.length; i++) {
            var w = janelas[i];
            if (w && !w.isDestroyed && ehJanelaLiberacaoControleProducao(w)) {
                configurarJanelaLiberacaoControleProducao(w);
            }
        }
    } catch(e) {}
}

// Hook nos controllers do Painel de Controle de Produção
function hookControllerPainelControleProducao() {
    if (!window.GMF || !window.GMF.controller || !window.GMF.controller.dominio || !window.GMF.controller.dominio.Industria) return;
    var ind = window.GMF.controller.dominio.Industria;
    if (ind.ControllerDePainelDeControleDeProducao && ind.ControllerDePainelDeControleDeProducao.prototype) {
        var proto = ind.ControllerDePainelDeControleDeProducao.prototype;
        if (proto.acaoExecutarSegundaAcao && !proto.acaoExecutarSegundaAcao._agLiberacaoHooked) {
            var origSegunda = proto.acaoExecutarSegundaAcao;
            proto.acaoExecutarSegundaAcao = function() {
                window.__ERP_EM_OPERACAO_PRODUCAO = Date.now();
                window.__ERP_ULTIMO_ACAO_EXECUTAR = Date.now();
                ultimoMomentoUsuario = Date.now();
                try {
                    sessionStorage.setItem('ULTIMO_CLIQUE_MANUAL', String(Date.now()));
                } catch(e) {}
                var ret = origSegunda.apply(this, arguments);
                setTimeout(configurarJanelasLiberacaoControleProducao, 10);
                setTimeout(configurarJanelasLiberacaoControleProducao, 50);
                setTimeout(configurarJanelasLiberacaoControleProducao, 150);
                setTimeout(configurarJanelasLiberacaoControleProducao, 300);
                return ret;
            };
            proto.acaoExecutarSegundaAcao._agLiberacaoHooked = true;
        }
        if (proto.acaoExecutarTerceiraAcao && !proto.acaoExecutarTerceiraAcao._agLiberacaoHooked) {
            var origTerceira = proto.acaoExecutarTerceiraAcao;
            proto.acaoExecutarTerceiraAcao = function() {
                window.__ERP_EM_OPERACAO_PRODUCAO = Date.now();
                window.__ERP_ULTIMO_ACAO_EXECUTAR = Date.now();
                ultimoMomentoUsuario = Date.now();
                try {
                    sessionStorage.setItem('ULTIMO_CLIQUE_MANUAL', String(Date.now()));
                } catch(e) {}
                var ret = origTerceira.apply(this, arguments);
                setTimeout(configurarJanelasLiberacaoControleProducao, 10);
                setTimeout(configurarJanelasLiberacaoControleProducao, 50);
                setTimeout(configurarJanelasLiberacaoControleProducao, 150);
                setTimeout(configurarJanelasLiberacaoControleProducao, 300);
                return ret;
            };
            proto.acaoExecutarTerceiraAcao._agLiberacaoHooked = true;
        }
    }
}

// --------------------------------------------------------------------------
// 6.3 Janela "Alteração de Datas" (Manutenção de Datas)
// --------------------------------------------------------------------------

function ehJanelaAlteracaoDatasManutencao(win) {
    if (!win || win.isDestroyed) return false;
    try {
        var titulo = String(win.title || '');
        if (titulo.indexOf('Alteração de Datas') !== -1) return true;
        if (win.down && win.down('[itemid=txtNovaDataPrevisaoInicioM]') && win.down('[itemid=txtNovaDataPrevisaoFimM]')) return true;
    } catch(e) {}
    return false;
}

function configurarJanelaAlteracaoDatasManutencao(win) {
    if (!win || win.isDestroyed || !ehJanelaAlteracaoDatasManutencao(win)) return;

    try {
        var dtInicio = win.down ? (
            win.down('[itemid=txtNovaDataPrevisaoInicioM]') || 
            win.down('[name=txtNovaDataPrevisaoInicio]') ||
            win.down('datefieldGMF[fieldLabel*="Início"]')
        ) : null;

        var dtFim = win.down ? (
            win.down('[itemid=txtNovaDataPrevisaoFimM]') || 
            win.down('[name=txtNovaDataPrevisaoFim]') ||
            win.down('datefieldGMF[fieldLabel*="Término"]')
        ) : null;

        var lkMotivo = win.down ? (
            win.down('[itemid=lkMotivoM]') || 
            win.down('[name=lkMotivo]') ||
            win.down('LookupDeMotivo')
        ) : null;

        // Foco automático no campo Nova Previsão Início ao abrir
        if (dtInicio && !win._agFocoInicioAplicado) {
            win.defaultFocus = dtInicio;
            setTimeout(function() {
                try {
                    if (dtInicio && !dtInicio.isDestroyed) {
                        dtInicio.focus(true, 10);
                        win._agFocoInicioAplicado = true;
                    }
                } catch(e) {}
            }, 60);
        }

        // 1. Motivo padrão "P4" ao abrir a janela (sem forçar se o usuário alterar)
        if (!win._agMotivoPadraoP4Definido && lkMotivo) {
            var cpMotivo = lkMotivo.down ? (lkMotivo.down('[itemid=campoDePesquisa]') || lkMotivo.down('campoDePesquisa')) : null;
            var valMotivo = lkMotivo.getValue ? lkMotivo.getValue() : null;
            var rawMotivo = cpMotivo && cpMotivo.getRawValue ? cpMotivo.getRawValue() : '';

            // Só preenche se o campo estiver vazio ao entrar
            if (!valMotivo && !rawMotivo) {
                try {
                    if (typeof lkMotivo.setValue === 'function') lkMotivo.setValue('P4');
                    if (cpMotivo) {
                        if (typeof cpMotivo.setValue === 'function') cpMotivo.setValue('P4');
                        if (typeof cpMotivo.setRawValue === 'function') cpMotivo.setRawValue('P4');
                        if (cpMotivo.inputEl && cpMotivo.inputEl.dom) cpMotivo.inputEl.dom.value = 'P4';
                    }
                    var hiddenId = lkMotivo.down ? lkMotivo.down('[itemid=txtLookupId]') : null;
                    if (hiddenId) {
                        hiddenId.value = 'P4';
                        if (typeof hiddenId.setValue === 'function') hiddenId.setValue('P4');
                    }
                    win._agMotivoPadraoP4Definido = true;
                } catch(e) {}
            }
        }

        // 2. Espelhar Nova Previsão Início -> Nova Previsão Término ao dar Enter ou Tab
        if (!win._agEspelhamentoDatasHooked && dtInicio && dtFim) {
            var espelharDataInicioParaTermino = function() {
                try {
                    var val = dtInicio.getValue ? dtInicio.getValue() : null;
                    var raw = dtInicio.getRawValue ? dtInicio.getRawValue() : '';
                    if (!raw && dtInicio.inputEl && dtInicio.inputEl.dom) {
                        raw = dtInicio.inputEl.dom.value;
                    }

                    if (val || (raw && raw.trim() !== '')) {
                        if (val && typeof dtFim.setValue === 'function') {
                            dtFim.setValue(val);
                        }
                        if (raw && typeof dtFim.setRawValue === 'function') {
                            dtFim.setRawValue(raw);
                        }
                        if (dtFim.inputEl && dtFim.inputEl.dom && raw) {
                            dtFim.inputEl.dom.value = raw;
                        }
                        if (typeof dtFim.validate === 'function') {
                            dtFim.validate();
                        }
                    }
                } catch(e) {}
            };

            // ExtJS specialkey (Enter ou Tab)
            dtInicio.on('specialkey', function(cmp, ev) {
                var k = ev && typeof ev.getKey === 'function' ? ev.getKey() : 0;
                if (k === 13 || k === 9 || (window.Ext && (k === window.Ext.EventObject.ENTER || k === window.Ext.EventObject.TAB))) {
                    espelharDataInicioParaTermino();
                }
            });

            // ExtJS blur (ao sair do campo)
            dtInicio.on('blur', function() {
                espelharDataInicioParaTermino();
            });

            // ExtJS select (ao escolher no calendário)
            dtInicio.on('select', function() {
                espelharDataInicioParaTermino();
            });

            // DOM nativo keydown (Enter ou Tab)
            if (dtInicio.inputEl && dtInicio.inputEl.dom) {
                dtInicio.inputEl.dom.addEventListener('keydown', function(ev) {
                    if (ev.key === 'Enter' || ev.keyCode === 13 || ev.key === 'Tab' || ev.keyCode === 9) {
                        setTimeout(espelharDataInicioParaTermino, 15);
                    }
                });
            }

            win._agEspelhamentoDatasHooked = true;
        }
    } catch(e) {}
}

function configurarJanelasAlteracaoDatasManutencao() {
    if (!window.Ext || !window.Ext.ComponentQuery) return;
    try {
        var janelas = window.Ext.ComponentQuery.query('window') || [];
        for (var i = 0; i < janelas.length; i++) {
            var w = janelas[i];
            if (w && !w.isDestroyed && ehJanelaAlteracaoDatasManutencao(w)) {
                configurarJanelaAlteracaoDatasManutencao(w);
            }
        }
    } catch(e) {}
}

// --------------------------------------------------------------------------
// 6.4 Confirmação de Itens da Manutenção de Datas (Filtro e Exclusão de Meses Anteriores)
// --------------------------------------------------------------------------

function converterParaDate(val) {
    if (!val) return null;
    if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
    if (typeof val === 'number') return new Date(val);
    if (typeof val === 'string') {
        var matchAsp = /\/Date\((-?\d+)/.exec(val);
        if (matchAsp) return new Date(parseInt(matchAsp[1], 10));

        var matchBr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(val.trim());
        if (matchBr) {
            return new Date(parseInt(matchBr[3], 10), parseInt(matchBr[2], 10) - 1, parseInt(matchBr[1], 10));
        }

        var parsed = Date.parse(val);
        if (!isNaN(parsed)) return new Date(parsed);
    }
    return null;
}

function ehItemDeDataAnterior(record) {
    if (!record) return false;
    var d = record.data || record;
    var rawAnt = d.DataPrevisaoInicioAnterior || d.DataPrevisaoFinalAnterior;
    var rawNova = d.DataPrevisaoInicioAtual || d.DataPrevisaoFinalAtual;

    var dtAnt = converterParaDate(rawAnt);
    var dtNova = converterParaDate(rawNova);

    if (!dtAnt) return false;

    // Normaliza para o início do dia (00:00:00)
    var dAnt = new Date(dtAnt.getFullYear(), dtAnt.getMonth(), dtAnt.getDate(), 0, 0, 0, 0);

    // Se houver nova data definida, verifica se foi colocada para frente
    if (dtNova) {
        var dNova = new Date(dtNova.getFullYear(), dtNova.getMonth(), dtNova.getDate(), 0, 0, 0, 0);
        if (dNova.getTime() <= dAnt.getTime()) {
            return false; // Não foi colocada para a frente
        }
    }

    // Regra: pegar apenas as datas que são até o último dia do mês anterior e foram colocadas para frente.
    // Datas que já estão no mês atual (ou futuro) e forem mudadas não devem aparecer.
    var hoje = new Date();
    var primeiroDiaMesAtual = new Date(hoje.getFullYear(), hoje.getMonth(), 1, 0, 0, 0, 0);

    return dAnt.getTime() < primeiroDiaMesAtual.getTime();
}
var ehItemDeMesAnterior = ehItemDeDataAnterior;

function isGridConfirmacaoManutencaoDatas(grid) {
    if (!grid || grid.isDestroyed) return false;
    try {
        var itemId = String(grid.itemId || grid.itemid || '').toLowerCase();
        if (itemId === 'listadeitensconfirmacaomanutencaodedatas') return true;

        var xtype = String(grid.xtype || '').toLowerCase();
        if (xtype.indexOf('listviewdeconfirmacaodedocumentosparamanutencaodedatas') !== -1) return true;

        var cls = String(grid.$className || '');
        if (cls.indexOf('ListViewDeConfirmacaoDeDocumentosParaManutencaoDeDatas') !== -1) return true;

        var headerCt = grid.headerCt || (grid.getView && grid.getView().headerCt);
        if (headerCt && typeof headerCt.getGridColumns === 'function') {
            var cols = headerCt.getGridColumns() || [];
            var temAnt = false, temAtual = false;
            for (var i = 0; i < cols.length; i++) {
                var dIndex = cols[i] ? cols[i].dataIndex : '';
                if (dIndex === 'DataPrevisaoInicioAnterior') temAnt = true;
                if (dIndex === 'DataPrevisaoInicioAtual') temAtual = true;
            }
            if (temAnt && temAtual) return true;
        }
    } catch(e) {}
    return false;
}

function obterGridConfirmacaoManutencaoDatas() {
    if (!window.Ext || !window.Ext.ComponentQuery) return null;
    try {
        var grids = window.Ext.ComponentQuery.query('ListViewDeConfirmacaoDeDocumentosParaManutencaoDeDatas') || [];
        for (var i = 0; i < grids.length; i++) {
            if (grids[i] && !grids[i].isDestroyed) return grids[i];
        }
        grids = window.Ext.ComponentQuery.query('[itemid=listaDeitensConfirmacaoManutencaoDeDatas]') || [];
        for (var j = 0; j < grids.length; j++) {
            if (grids[j] && !grids[j].isDestroyed) return grids[j];
        }
    } catch(e) {}
    return null;
}

function obterItensDatasAnteriores(grid) {
    if (!grid) return [];
    var store = grid.getStore ? grid.getStore() : null;
    if (!store) return [];
    var itens = [];
    store.each(function(rec) {
        if (ehItemDeDataAnterior(rec)) {
            itens.push(rec);
        }
    });
    return itens;
}
var obterItensMesesAnteriores = obterItensDatasAnteriores;

var __ULTIMO_CONTROLLER_MANUTENCAO_DATAS = null;

function obterControllerManutencao(grid) {
    if (grid && grid._controllerManutencao) return grid._controllerManutencao;

    // 1. Procura na arvore hierarquica do grid (prioridade maxima para a aba atual)
    if (grid) {
        var views = [
            grid.up('EditViewDeSelecaoDeDocumentoParaManutencaoDeDatas'),
            grid.up('EditViewDeConfirmacaoDeAlteracoesParaManutencaoDeDatas'),
            grid.up('EditViewDeParametrosManutencaoDeDatas'),
            grid.up('formularioPadrao'),
            grid.up('[identificador=selecaoDeDocumentosParaManutencaoDeDatas]'),
            grid.up('[identificador=confirmacaoDeDocumentosParaManutencaoDeDatas]'),
            grid.up('panel')
        ];
        for (var i = 0; i < views.length; i++) {
            var v = views[i];
            if (v) {
                if (v.config && v.config.contexto) {
                    grid._controllerManutencao = v.config.contexto;
                    window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = v.config.contexto;
                    return v.config.contexto;
                }
                if (v.contexto) {
                    grid._controllerManutencao = v.contexto;
                    window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = v.contexto;
                    return v.contexto;
                }
            }
        }
    }

    if (window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS) return window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS;

    // 2. Procura em todos os componentes de formulario abertos na aplicacao
    if (window.Ext && window.Ext.ComponentQuery) {
        var forms = window.Ext.ComponentQuery.query('EditViewDeSelecaoDeDocumentoParaManutencaoDeDatas') || [];
        for (var f = 0; f < forms.length; f++) {
            var cf = forms[f];
            if (cf && cf.config && cf.config.contexto) {
                window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = cf.config.contexto;
                return cf.config.contexto;
            }
            if (cf && cf.contexto) {
                window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = cf.contexto;
                return cf.contexto;
            }
        }

        var formsConf = window.Ext.ComponentQuery.query('EditViewDeConfirmacaoDeAlteracoesParaManutencaoDeDatas') || [];
        for (var fc = 0; fc < formsConf.length; fc++) {
            var cfc = formsConf[fc];
            if (cfc && cfc.config && cfc.config.contexto) {
                window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = cfc.config.contexto;
                return cfc.config.contexto;
            }
            if (cfc && cfc.contexto) {
                window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = cfc.contexto;
                return cfc.contexto;
            }
        }
    }

    // 3. Procura no registro de controllers do GMF.app
    if (window.GMF && window.GMF.app) {
        if (typeof window.GMF.app.getController === 'function') {
            try {
                var c1 = window.GMF.app.getController('dominio.MovimentacaoDeEntradaESaida.ManutencaoDeDatas.ControllerDeManutencaoDeDatas');
                if (c1) {
                    window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = c1;
                    return c1;
                }
            } catch(e) {}
            try {
                var c2 = window.GMF.app.getController('GMF.controller.dominio.MovimentacaoDeEntradaESaida.ManutencaoDeDatas.ControllerDeManutencaoDeDatas');
                if (c2) {
                    window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = c2;
                    return c2;
                }
            } catch(e) {}
        }
        if (window.GMF.app.controllers) {
            var col = window.GMF.app.controllers;
            if (col.items && Array.isArray(col.items)) {
                for (var j = 0; j < col.items.length; j++) {
                    var item = col.items[j];
                    if (item && item.$className && item.$className.indexOf('ControllerDeManutencaoDeDatas') !== -1) {
                        window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = item;
                        return item;
                    }
                }
            }
            if (typeof col.get === 'function') {
                var c3 = col.get('dominio.MovimentacaoDeEntradaESaida.ManutencaoDeDatas.ControllerDeManutencaoDeDatas') ||
                         col.get('GMF.controller.dominio.MovimentacaoDeEntradaESaida.ManutencaoDeDatas.ControllerDeManutencaoDeDatas');
                if (c3) {
                    window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = c3;
                    return c3;
                }
            }
        }
    }

    return null;
}

function configurarGridConfirmacaoManutencaoDatas(grid) {
    if (!grid || grid.isDestroyed || !isGridConfirmacaoManutencaoDatas(grid)) return;

    try {
        var topTb = grid.getDockedItems ? grid.getDockedItems('toolbar[dock="top"]')[0] : (grid.down ? grid.down('toolbar[dock="top"]') : null);
        if (topTb) {
            if (topTb.hidden && typeof topTb.show === 'function') {
                topTb.show();
            }

            var btn = topTb.down ? (topTb.down('#btnItensDatasAnteriores') || topTb.down('#btnItensMesesAnteriores')) : null;
            var itens = obterItensDatasAnteriores(grid);
            var qtd = itens.length;

            if (!btn) {
                if (!topTb.down('#sepMesesAntTop')) {
                    topTb.add({ xtype: 'tbseparator', itemId: 'sepMesesAntTop' });
                }

                btn = Ext.create('Ext.button.Button', {
                    itemId: 'btnItensDatasAnteriores',
                    text: 'Datas Anteriores (' + qtd + ')',
                    tooltip: 'Visualizar e excluir itens com data até o último dia do mês anterior colocados para frente',
                    cls: 'ag-btn-meses-ant' + (qtd > 0 ? ' ag-btn-meses-ant-destaque' : ''),
                    handler: function() {
                        abrirModalItensDatasAnteriores(grid);
                    }
                });
                topTb.add(btn);
                if (topTb.updateLayout) topTb.updateLayout();
            } else {
                btn.setText('Datas Anteriores (' + qtd + ')');
                if (qtd > 0) {
                    btn.addCls('ag-btn-meses-ant-destaque');
                } else {
                    btn.removeCls('ag-btn-meses-ant-destaque');
                }
            }
        }

        var st = grid.getStore ? grid.getStore() : null;
        if (st && !st._agMonitorMesesAnt) {
            var atualizarBtn = function() {
                var b = grid.down ? (grid.down('#btnItensDatasAnteriores') || grid.down('#btnItensMesesAnteriores')) : null;
                if (b) {
                    var it = obterItensDatasAnteriores(grid);
                    b.setText('Datas Anteriores (' + it.length + ')');
                    if (it.length > 0) {
                        b.addCls('ag-btn-meses-ant-destaque');
                    } else {
                        b.removeCls('ag-btn-meses-ant-destaque');
                    }
                }
            };
            st.on('datachanged', atualizarBtn);
            st.on('load', atualizarBtn);
            st.on('remove', atualizarBtn);
            st._agMonitorMesesAnt = true;
        }
    } catch(e) {}
}

function abrirModalItensDatasAnteriores(grid) {
    if (!grid || grid.isDestroyed) return;

    var itens = obterItensDatasAnteriores(grid);
    if (!itens || itens.length === 0) {
        Ext.Msg.alert('Informação', 'Não foram encontrados itens com data até o último dia do mês anterior colocados para frente no lote atual.');
        return;
    }

    var dadosGrid = itens.map(function(rec) {
        var d = Ext.apply({}, rec.data);
        d._origRecord = rec;
        return d;
    });

    var popupStore = Ext.create('Ext.data.Store', {
        fields: [
            'ID', 'IDDoDocumento', 'NumeroDoItem', 'NumeroDoSubItem',
            'NumeroCompletoDocumento', 'NumeroItemESubitem', 'Produto',
            'PostoDeTrabalho', 'DataPrevisaoInicioAnterior', 'DataPrevisaoFinalAnterior',
            'DataPrevisaoInicioAtual', 'DataPrevisaoFinalAtual', 'Observacao', '_origRecord'
        ],
        data: dadosGrid
    });

    var selModelPopup = Ext.create('Ext.selection.CheckboxModel', {
        mode: 'MULTI',
        showHeaderCheckbox: true,
        checkOnly: false
    });

    var popupGrid = Ext.create('Ext.grid.Panel', {
        store: popupStore,
        selModel: selModelPopup,
        border: 0,
        columns: [
            { header: "Documento", dataIndex: "NumeroCompletoDocumento", width: 140 },
            { header: "Núm. Item", dataIndex: "NumeroItemESubitem", width: 70 },
            { header: "Produto", dataIndex: "Produto", flex: 1 },
            { header: "Posto de Trabalho", dataIndex: "PostoDeTrabalho", width: 130 },
            { 
                header: "Data Anterior", 
                dataIndex: "DataPrevisaoInicioAnterior", 
                width: 105, 
                renderer: Ext.util.Format.dateRenderer("d/m/Y") 
            },
            { 
                header: "Nova Data", 
                dataIndex: "DataPrevisaoInicioAtual", 
                width: 105, 
                renderer: Ext.util.Format.dateRenderer("d/m/Y") 
            }
        ],
        tbar: [
            {
                xtype: 'tbtext',
                text: 'Itens com data até o último dia do mês anterior colocados para frente: <b>' + itens.length + '</b>',
                style: 'font-size: 11px; color: #15428b; font-family: tahoma, arial, verdana, sans-serif;'
            },
            '->',
            {
                text: 'Marcar Todos',
                handler: function() {
                    selModelPopup.selectAll();
                }
            },
            {
                text: 'Desmarcar Todos',
                handler: function() {
                    selModelPopup.deselectAll();
                }
            }
        ]
    });

    var win = Ext.create('Ext.window.Window', {
        title: 'Itens com Datas de Meses Anteriores Colocados para Frente',
        width: 880,
        height: 480,
        modal: true,
        layout: 'fit',
        items: [popupGrid],
        buttons: [
            {
                text: 'Excluir Selecionados da Alteração',
                iconCls: 'iconeExcluir',
                style: 'font-weight: bold;',
                handler: function() {
                    var selecionados = selModelPopup.getSelection();
                    if (!selecionados || selecionados.length === 0) {
                        Ext.Msg.alert('Atenção', 'Selecione ao menos um item da lista para excluir da alteração.');
                        return;
                    }

                    Ext.Msg.confirm(
                        'Confirmar Exclusão',
                        'Deseja realmente excluir os <b>' + selecionados.length + '</b> item(ns) selecionado(s) da alteração de datas?<br/><br/><small>Esses itens serão removidos desta alteração e manterão suas datas originais.</small>',
                        function(resp) {
                            if (resp === 'yes') {
                                var ctrl = obterControllerManutencao(grid);
                                var storePrincipal = grid.getStore();
                                var removidos = 0;

                                selecionados.forEach(function(sel) {
                                    var idDoc = sel.get('IDDoDocumento');
                                    var numItem = sel.get('NumeroDoItem');
                                    var numSub = sel.get('NumeroDoSubItem');

                                    // 1. Remove da Store da Grid de Confirmação Principal
                                    if (storePrincipal) {
                                        var idxGrid = storePrincipal.findBy(function(rec) {
                                            return rec.get('IDDoDocumento') == idDoc &&
                                                   rec.get('NumeroDoItem') == numItem &&
                                                   rec.get('NumeroDoSubItem') == numSub;
                                        });
                                        if (idxGrid !== -1) {
                                            storePrincipal.removeAt(idxGrid);
                                        }
                                    }

                                    // 2. Remove do array interno do Controller (listaDeItensParaManutencao)
                                    if (ctrl && Array.isArray(ctrl.listaDeItensParaManutencao)) {
                                        for (var k = 0; k < ctrl.listaDeItensParaManutencao.length; k++) {
                                            var it = ctrl.listaDeItensParaManutencao[k];
                                            var d = it.data || it;
                                            if (d.IDDoDocumento == idDoc && d.NumeroDoItem == numItem && d.NumeroDoSubItem == numSub) {
                                                ctrl.listaDeItensParaManutencao.splice(k, 1);
                                                break;
                                            }
                                        }
                                    }

                                    // 3. Remove da Store da Grid do Popup
                                    popupStore.remove(sel);
                                    removidos++;
                                });

                                if (grid.getView && typeof grid.getView().refresh === 'function') {
                                    grid.getView().refresh();
                                }

                                var itRestantes = obterItensDatasAnteriores(grid);
                                var btnTop = grid.down ? (grid.down('#btnItensDatasAnteriores') || grid.down('#btnItensMesesAnteriores')) : null;
                                if (btnTop) {
                                    btnTop.setText('Datas Anteriores (' + itRestantes.length + ')');
                                    if (itRestantes.length > 0) {
                                        btnTop.addCls('ag-btn-meses-ant-destaque');
                                    } else {
                                        btnTop.removeCls('ag-btn-meses-ant-destaque');
                                    }
                                }

                                mostrarToastNotificacao('<b>' + removidos + '</b> item(ns) removido(s) da alteração com sucesso!');

                                if (popupStore.getCount() === 0) {
                                    win.close();
                                }
                            }
                        }
                    );
                }
            },
            {
                text: 'Fechar',
                handler: function() {
                    win.close();
                }
            }
        ]
    });

    win.show();
}
var abrirModalItensMesesAnteriores = abrirModalItensDatasAnteriores;


// --------------------------------------------------------------------------
// 6.4.1 Janela de Progresso Real e Processamento Otimizado (Manutencao de Datas)
// --------------------------------------------------------------------------

function combinarIdsDosLogs(acumulador, novosIds) {
    if (novosIds === null || novosIds === undefined || novosIds === '') return acumulador;
    if (acumulador === null || acumulador === undefined || acumulador === '') {
        return Array.isArray(novosIds) ? novosIds.slice() : novosIds;
    }
    if (Array.isArray(acumulador) && Array.isArray(novosIds)) {
        return acumulador.concat(novosIds);
    }
    if (Array.isArray(novosIds)) {
        var strAcum = String(acumulador);
        var strNovos = novosIds.join(',');
        return strAcum ? (strAcum + ',' + strNovos) : strNovos;
    }
    if (Array.isArray(acumulador)) {
        var partes = String(novosIds).split(',');
        return acumulador.concat(partes);
    }
    var s1 = String(acumulador).trim();
    var s2 = String(novosIds).trim();
    if (!s1) return s2;
    if (!s2) return s1;
    return s1 + ',' + s2;
}

function removerItensSalvosDaManutencao(controller, grid, itensSalvos) {
    if (!itensSalvos || !itensSalvos.length) return;
    var store = (grid && grid.getStore) ? grid.getStore() : null;

    // 1. Remove da Store da Grid de Confirmacao visual
    if (store) {
        var recordsParaRemover = [];
        itensSalvos.forEach(function(item) {
            var d = item.data || item;
            var idDoc = d.IDDoDocumento;
            var numItem = d.NumeroDoItem;
            var numSub = d.NumeroDoSubItem;
            var idx = store.findBy(function(rec) {
                var rd = rec.data || rec;
                return rd.IDDoDocumento == idDoc &&
                       rd.NumeroDoItem == numItem &&
                       rd.NumeroDoSubItem == numSub;
            });
            if (idx !== -1) {
                recordsParaRemover.push(store.getAt(idx));
            }
        });
        if (recordsParaRemover.length > 0) {
            store.remove(recordsParaRemover);
        }
    }

    // 2. Remove do array interno do Controller (listaDeItensParaManutencao)
    if (controller && Array.isArray(controller.listaDeItensParaManutencao)) {
        var mapaSalvos = {};
        itensSalvos.forEach(function(item) {
            var d = item.data || item;
            var chave = d.IDDoDocumento + '_' + d.NumeroDoItem + '_' + d.NumeroDoSubItem;
            mapaSalvos[chave] = true;
        });

        controller.listaDeItensParaManutencao = controller.listaDeItensParaManutencao.filter(function(itCtrl) {
            var cd = itCtrl.data || itCtrl;
            var chave = cd.IDDoDocumento + '_' + cd.NumeroDoItem + '_' + cd.NumeroDoSubItem;
            return !mapaSalvos[chave];
        });
    }

    if (grid && grid.getView && typeof grid.getView().refresh === 'function') {
        grid.getView().refresh();
    }

    // 3. Atualiza botao de Datas Anteriores se existir
    if (grid && typeof obterItensDatasAnteriores === 'function') {
        var itRestantes = obterItensDatasAnteriores(grid);
        var btnTop = grid.down ? (grid.down('#btnItensDatasAnteriores') || grid.down('#btnItensMesesAnteriores')) : null;
        if (btnTop) {
            btnTop.setText('Datas Anteriores (' + itRestantes.length + ')');
            if (itRestantes.length > 0) {
                btnTop.addCls('ag-btn-meses-ant-destaque');
            } else {
                btnTop.removeCls('ag-btn-meses-ant-destaque');
            }
        }
    }
}

function criarJanelaProgressoManutencaoDatas(totalItens, totalLotes) {
    var segundosDecorridos = 0;
    var timerInterval = null;

    var lblTitulo = Ext.create('Ext.Component', {
        html: '<div style="font-size: 13px; font-weight: bold; color: #15428b; margin-bottom: 4px;">Atualizando Datas de Previsao</div>' +
              '<div style="font-size: 11px; color: #64748b; margin-bottom: 12px;">' +
              (totalLotes > 1 ? 'Processando alteracoes em lotes com remocao em tempo real e protecao contra perda de dados.' : 'Gravando alteracoes com timeout expandido para garantir estabilidade.') +
              '</div>'
    });

    var barraProgresso = Ext.create('Ext.ProgressBar', {
        width: '100%',
        height: 22,
        value: 0,
        text: 'Iniciando (0 de ' + totalItens + ')...',
        cls: 'ag-progressbar-lote'
    });

    var lblStatusLote = Ext.create('Ext.Component', {
        html: '<div style="font-size: 11px; font-weight: 600; color: #1e293b; margin-top: 10px;">' +
              (totalLotes > 1 ? 'Lote 1 de ' + totalLotes + ' em processamento...' : 'Gravando ' + totalItens + ' item(ns)...') +
              '</div>'
    });

    var lblInfoDoc = Ext.create('Ext.Component', {
        html: '<div style="font-size: 10px; color: #64748b; margin-top: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Aguardando resposta do servidor...</div>'
    });

    var lblTimer = Ext.create('Ext.Component', {
        html: '<div style="font-size: 10px; color: #94a3b8; text-align: right; margin-top: 6px;">Tempo decorrido: 00:00</div>'
    });

    var btnCancelar = Ext.create('Ext.button.Button', {
        text: 'Cancelar',
        cls: 'ag-btn-extjs',
        handler: function() {
            if (win.onCancelar) win.onCancelar();
        }
    });

    var btnTentarNovamente = Ext.create('Ext.button.Button', {
        text: 'Tentar Novamente Lote',
        cls: 'ag-btn-extjs',
        style: 'margin-right: 6px;',
        hidden: true,
        handler: function() {
            if (win.onTentarNovamente) win.onTentarNovamente();
        }
    });

    var btnPularLote = Ext.create('Ext.button.Button', {
        text: 'Pular Este Lote',
        cls: 'ag-btn-extjs',
        style: 'margin-right: 6px;',
        hidden: true,
        handler: function() {
            if (win.onPularLote) win.onPularLote();
        }
    });

    var btnPausarManter = Ext.create('Ext.button.Button', {
        text: 'Manter Restantes na Tela',
        cls: 'ag-btn-extjs',
        hidden: true,
        handler: function() {
            if (win.onPausarManter) win.onPausarManter();
        }
    });

    var win = Ext.create('Ext.window.Window', {
        title: 'Manutencao de Datas - ' + (totalLotes > 1 ? 'Processamento em Lote' : 'Gravando'),
        width: 520,
        bodyPadding: '14 18',
        modal: true,
        closable: false,
        resizable: false,
        layout: 'anchor',
        items: [lblTitulo, barraProgresso, lblStatusLote, lblInfoDoc, lblTimer],
        buttons: [btnTentarNovamente, btnPularLote, btnPausarManter, btnCancelar]
    });

    function iniciarTimer() {
        if (!timerInterval) {
            timerInterval = setInterval(function() {
                segundosDecorridos++;
                var min = String(Math.floor(segundosDecorridos / 60));
                if (min.length < 2) min = '0' + min;
                var seg = String(segundosDecorridos % 60);
                if (seg.length < 2) seg = '0' + seg;
                lblTimer.update('<div style="font-size: 10px; color: #94a3b8; text-align: right; margin-top: 6px;">Tempo decorrido: ' + min + ':' + seg + '</div>');
            }, 1000);
        }
    }

    function pararTimer() {
        if (timerInterval) {
            clearInterval(timerInterval);
            timerInterval = null;
        }
    }

    win.on('show', function() {
        segundosDecorridos = 0;
        iniciarTimer();
    });

    win.atualizar = function(loteNum, totLotes, concluidos, totItens, infoItem) {
        var pct = totItens > 0 ? (concluidos / totItens) : 0;
        if (pct > 1) pct = 1;
        var pctNum = Math.round(pct * 100);
        barraProgresso.updateProgress(pct, pctNum + '% (' + concluidos + ' de ' + totItens + ' itens)');
        if (totLotes > 1) {
            lblStatusLote.update('<div style="font-size: 11px; font-weight: 600; color: #1e293b; margin-top: 10px;">Lote ' + loteNum + ' de ' + totLotes + ' (' + concluidos + ' de ' + totItens + ' concluidos)</div>');
        } else {
            lblStatusLote.update('<div style="font-size: 11px; font-weight: 600; color: #1e293b; margin-top: 10px;">Gravando dados no servidor...</div>');
        }
        if (infoItem) {
            lblInfoDoc.update('<div style="font-size: 10px; color: #64748b; margin-top: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Documento: <b>' + htmlEncodeSeguro(infoItem) + '</b></div>');
        }
    };

    win.modoRecuperacao = function(loteNum, totLotes, concluidos, totItens, detalheErro) {
        pararTimer();
        btnCancelar.setVisible(false);
        btnTentarNovamente.setVisible(true);
        btnPularLote.setVisible(true);
        btnPausarManter.setVisible(true);

        lblStatusLote.update(
            '<div style="font-size: 12px; font-weight: bold; color: #dc2626; margin-top: 10px;">Falha ao gravar Lote ' + loteNum + ' de ' + totLotes + '</div>' +
            '<div style="font-size: 11px; color: #475569; margin-top: 4px;">' + htmlEncodeSeguro(detalheErro || 'O servidor nao respondeu apos tentativas automaticas.') + '</div>' +
            '<div style="font-size: 11px; color: #15803d; margin-top: 4px; font-weight: 600;">' + concluidos + ' de ' + totItens + ' itens ja foram salvos e removidos da tela com sucesso.</div>'
        );
        lblInfoDoc.update('<div style="font-size: 11px; color: #64748b; margin-top: 4px;">Escolha uma acao abaixo para prosseguir com seguranca:</div>');
    };

    win.retomarProcessamento = function() {
        btnCancelar.setVisible(true);
        btnTentarNovamente.setVisible(false);
        btnPularLote.setVisible(false);
        btnPausarManter.setVisible(false);
        iniciarTimer();
    };

    win.concluir = function(callback) {
        pararTimer();
        barraProgresso.updateProgress(1, '100% - Concluido!');
        lblStatusLote.update('<div style="font-size: 11px; font-weight: 600; color: #15803d; margin-top: 10px;">Todas as alteracoes foram gravadas com sucesso!</div>');
        setTimeout(function() {
            if (typeof callback === 'function') callback();
        }, 150);
    };

    win.fechar = function() {
        pararTimer();
        try {
            win.close();
            win.destroy();
        } catch(e) {}
    };

    return win;
}

function executarSalvarManutencaoEmLotes(controller, b) {
    if (!b || !b.formulario || !b.formulario.getForm().isValid()) {
        if (window.GMF && window.GMF.servico && window.GMF.servico.Util && window.GMF.servico.Util.Funcoes) {
            window.GMF.servico.Util.Funcoes.customMessageBox("Status", "Por favor, preencha todos os campos corretamente.", Ext.MessageBox.WARNING);
        } else {
            Ext.Msg.alert("Status", "Por favor, preencha todos os campos corretamente.");
        }
        return;
    }

    var itensOriginais = controller.listaDeItensParaManutencao;
    if (!itensOriginais || !Array.isArray(itensOriginais) || itensOriginais.length === 0) {
        if (window.GMF && window.GMF.servico && window.GMF.servico.Util && window.GMF.servico.Util.Funcoes) {
            window.GMF.servico.Util.Funcoes.customMessageBox("Status", "Nenhum item selecionado para alteracao de datas.", Ext.MessageBox.WARNING);
        } else {
            Ext.Msg.alert("Status", "Nenhum item selecionado para alteracao de datas.");
        }
        return;
    }

    // Grid do Passo 3 (Confirmacao de Itens Selecionados)
    var gridConfirmacao = (b.formulario && b.formulario.down ? (b.formulario.down('grid') || b.formulario.down('ListViewDeConfirmacaoDeDocumentosParaManutencaoDeDatas') || b.formulario.down('[itemid=listaDeitensConfirmacaoManutencaoDeDatas]')) : null) || obterGridConfirmacaoManutencaoDatas();

    // 1. Mapear todos os itens para o formato ProjecaoDeManutencaoDeDatasDeProducao (SEM poluir f.data com campos extras)
    var listaCompleta = [];
    var infoItens = [];
    var registrosOriginais = [];

    Ext.each(itensOriginais, function(g) {
        var f = Ext.create("GMF.model.Projecao.MovimentacaoDeEntradaESaida.ManutencaoDeDatas.ProjecaoDeManutencaoDeDatasDeProducao");
        f.data.ID = g.data.ID;
        f.data.IDDoDocumento = g.data.IDDoDocumento;
        f.data.NumeroDoItem = g.data.NumeroDoItem;
        f.data.NumeroDoSubItem = g.data.NumeroDoSubItem;
        f.data.DataPrevisaoInicioAnterior = g.data.DataPrevisaoInicioAnterior;
        f.data.DataPrevisaoInicioAtual = g.data.DataPrevisaoInicioAtual;
        f.data.DataPrevisaoFinalAnterior = g.data.DataPrevisaoFinalAnterior;
        f.data.DataPrevisaoFinalAtual = g.data.DataPrevisaoFinalAtual;
        f.data.CodigoDoMotivo = g.data.CodigoDoMotivo;
        f.data.Observacao = g.data.Observacao;
        f.data.EhEntrada = g.data.EhEntrada;
        listaCompleta.push(f.data);
        registrosOriginais.push(g);

        // Metadados amigaveis para a interface mantidos fora do objeto f.data enviado ao servidor
        var doc = g.data.NumeroCompletoDocumento || (g.data.NumeroDoDocumento ? ('Doc ' + g.data.NumeroDoDocumento) : 'OP');
        var item = g.data.NumeroItemESubitem != null ? g.data.NumeroItemESubitem : (g.data.NumeroDoItem + (g.data.NumeroDoSubItem ? '.' + g.data.NumeroDoSubItem : ''));
        infoItens.push(doc + (item ? ' (Item ' + item + ')' : ''));
    });

    var totalItens = listaCompleta.length;
    var tmv = b.model && b.model.data ? b.model.data.IdDoTipoDeMovimento : null;
    var perfil = b.model && b.model.data ? b.model.data.PerfilTMV : null;

    // Se houver poucos itens (<= 25), executa em ENVIO DIRETO UNICO (super rapido, < 1s, sem overhead de loop)
    var LIMITE_LOTE_UNICO = 25;
    if (totalItens <= LIMITE_LOTE_UNICO) {
        var modalProgressoDireto = criarJanelaProgressoManutencaoDatas(totalItens, 1);
        modalProgressoDireto.show();
        modalProgressoDireto.atualizar(1, 1, 0, totalItens, infoItens[0] || '');

        var payloadDireto = {
            lista: listaCompleta,
            tmv: tmv,
            perfil: perfil
        };

        var tentativasDireto = 0;
        function enviarLoteDireto() {
            Ext.Ajax.request({
                timeout: 120000,
                url: "ManutencaoDeDatas/Salvar",
                method: "POST",
                params: Ext.encode(payloadDireto),
                headers: { "Content-Type": "application/json" },
                scope: controller,
                success: function(resp) {
                    var dadosResp;
                    try {
                        dadosResp = Ext.decode(resp.responseText);
                    } catch(e) {
                        dadosResp = {};
                    }

                    removerItensSalvosDaManutencao(controller, gridConfirmacao, registrosOriginais);

                    modalProgressoDireto.concluir(function() {
                        modalProgressoDireto.fechar();
                        if (Ext.Msg && Ext.Msg.isVisible && Ext.Msg.isVisible()) {
                            Ext.Msg.hide();
                        }

                        // Atribui exatamente o idDosLogs retornado (como no ERP nativo)
                        var logsId = dadosResp ? dadosResp.idDosLogs : null;
                        if (!logsId || (Array.isArray(logsId) && logsId.length === 0)) {
                            logsId = '0'; // Protege para que ListarAlteracoes nao faca full scan no banco
                        }
                        controller.idsLogAlteracoes = logsId;

                        if (window.GMF && window.GMF.servico && window.GMF.servico.Util && window.GMF.servico.Util.Funcoes) {
                            GMF.servico.Util.Funcoes.customMessageBox("Status", "Alteracoes de data realizadas com sucesso.", Ext.MessageBox.INFO);
                        } else {
                            mostrarToastNotificacao("Alteracoes de data realizadas com sucesso.");
                        }

                        controller.ativarPasso(b, controller.assistente.setarPasso(4));

                        if (b.formulario && b.formulario.up('tabContainer')) {
                            b.formulario.up('tabContainer').destroy();
                        }
                    });
                },
                failure: function(resp) {
                    if (tentativasDireto < 1) {
                        tentativasDireto++;
                        setTimeout(enviarLoteDireto, 2000);
                        return;
                    }
                    modalProgressoDireto.fechar();
                    if (Ext.Msg && Ext.Msg.isVisible && Ext.Msg.isVisible()) {
                        Ext.Msg.hide();
                    }
                    var msgErro = "Ocorreu um erro ao salvar as alteracoes no servidor.";
                    if (resp && resp.timedout) {
                        msgErro = "O tempo de resposta do servidor expirou ao gravar as alteracoes.";
                    }
                    if (window.GMF && window.GMF.servico && window.GMF.servico.Util && window.GMF.servico.Util.Funcoes) {
                        window.GMF.servico.Util.Funcoes.customMessageBox("Erro na Gravacao", msgErro, Ext.MessageBox.ERROR);
                    } else {
                        Ext.Msg.alert("Erro", msgErro);
                    }
                }
            });
        }
        enviarLoteDireto();
        return;
    }

    // Para grandes volumes (> 25 itens), executa em LOTES SEGUROS de 20 itens com remocao em tempo real e auto-retry
    var TAMANHO_LOTE = 20;

    // Montar os lotes estruturados com seus itens e registros correspondentes
    var lotes = [];
    for (var i = 0; i < totalItens; i += TAMANHO_LOTE) {
        var fim = Math.min(i + TAMANHO_LOTE, totalItens);
        lotes.push({
            indice: lotes.length,
            inicio: i,
            fim: fim,
            itensData: listaCompleta.slice(i, fim),
            registros: registrosOriginais.slice(i, fim),
            infoDoc: infoItens[i] || ''
        });
    }

    var totalLotes = lotes.length;
    var modalProgresso = criarJanelaProgressoManutencaoDatas(totalItens, totalLotes);
    modalProgresso.show();

    var canceladoPeloUsuario = false;
    modalProgresso.onCancelar = function() {
        canceladoPeloUsuario = true;
    };

    var todosIdsLogs = null;
    var itensSalvosComSucesso = 0;
    var lotesPulados = [];
    var indiceLoteAtual = 0;
    var tentativasLoteAtual = 0;
    var MAX_AUTO_RETRIES = 2;
    var DELAY_ENTRE_LOTES_MS = 350;

    function finalizarProcessamento() {
        modalProgresso.concluir(function() {
            modalProgresso.fechar();
            if (Ext.Msg && Ext.Msg.isVisible && Ext.Msg.isVisible()) {
                Ext.Msg.hide();
            }

            var itensPendentes = totalItens - itensSalvosComSucesso;

            // Se 100% dos itens foram salvos sem pendencias:
            if (itensPendentes === 0 && lotesPulados.length === 0) {
                controller.idsLogAlteracoes = todosIdsLogs || '0';

                if (window.GMF && window.GMF.servico && window.GMF.servico.Util && window.GMF.servico.Util.Funcoes) {
                    var msgSucesso = "Todas as <b>" + totalItens + "</b> alteracoes de datas foram realizadas com sucesso em " + totalLotes + " lotes!";
                    window.GMF.servico.Util.Funcoes.customMessageBox("Sucesso", msgSucesso, Ext.MessageBox.INFO);
                } else {
                    mostrarToastNotificacao("Alteracoes de data concluidas com sucesso!");
                }

                controller.ativarPasso(b, controller.assistente.setarPasso(4));

                if (b.formulario && b.formulario.up('tabContainer')) {
                    b.formulario.up('tabContainer').destroy();
                }
            } else {
                // Houve lotes pulados ou pendentes: NUNCA fecha a aba para nao perder os itens pendentes
                var msgAviso = "Processamento concluido com pendencias: <b>" + itensSalvosComSucesso + "</b> de <b>" + totalItens + "</b> itens foram salvos com sucesso e removidos da tela.<br><br><b>" + itensPendentes + "</b> itens permanecem na tela para que voce possa tentar novamente sem perder suas alteracoes.";
                if (window.GMF && window.GMF.servico && window.GMF.servico.Util && window.GMF.servico.Util.Funcoes) {
                    window.GMF.servico.Util.Funcoes.customMessageBox("Atencao", msgAviso, Ext.MessageBox.WARNING);
                } else {
                    Ext.Msg.alert("Atencao", msgAviso);
                }
            }
        });
    }

    function executarLote() {
        if (canceladoPeloUsuario) {
            modalProgresso.fechar();
            var msgCanc = 'Processamento interrompido. ' + itensSalvosComSucesso + ' itens foram salvos com sucesso e removidos da tela. Os itens restantes continuam disponiveis na tela.';
            mostrarToastNotificacao(msgCanc);
            return;
        }

        if (indiceLoteAtual >= totalLotes) {
            finalizarProcessamento();
            return;
        }

        var lote = lotes[indiceLoteAtual];
        modalProgresso.atualizar(indiceLoteAtual + 1, totalLotes, itensSalvosComSucesso, totalItens, lote.infoDoc);

        var payload = {
            lista: lote.itensData,
            tmv: tmv,
            perfil: perfil
        };

        Ext.Ajax.request({
            timeout: 120000,
            url: "ManutencaoDeDatas/Salvar",
            method: "POST",
            params: Ext.encode(payload),
            headers: { "Content-Type": "application/json" },
            scope: controller,
            success: function(resp) {
                var dadosResp;
                try {
                    dadosResp = Ext.decode(resp.responseText);
                } catch(err) {
                    dadosResp = {};
                }

                if (dadosResp && dadosResp.idDosLogs) {
                    todosIdsLogs = combinarIdsDosLogs(todosIdsLogs, dadosResp.idDosLogs);
                }

                // SUCESSO DO LOTE:
                // Remove os itens deste lote do controller e da grid visual em tempo real!
                removerItensSalvosDaManutencao(controller, gridConfirmacao, lote.registros);

                itensSalvosComSucesso += lote.itensData.length;
                indiceLoteAtual++;
                tentativasLoteAtual = 0;

                modalProgresso.atualizar(indiceLoteAtual, totalLotes, itensSalvosComSucesso, totalItens, lote.infoDoc);

                if (indiceLoteAtual < totalLotes) {
                    setTimeout(executarLote, DELAY_ENTRE_LOTES_MS);
                } else {
                    finalizarProcessamento();
                }
            },
            failure: function(resp) {
                // Se ainda restam tentativas automaticas, tenta novamente com backoff de 2.5s
                if (tentativasLoteAtual < MAX_AUTO_RETRIES) {
                    tentativasLoteAtual++;
                    var segEspera = 2.5;
                    var msgTentativa = "Instabilidade no servidor ao salvar lote " + (indiceLoteAtual + 1) + ". Tentando novamente em " + segEspera + "s (tentativa " + tentativasLoteAtual + " de " + MAX_AUTO_RETRIES + ")...";
                    modalProgresso.atualizar(indiceLoteAtual + 1, totalLotes, itensSalvosComSucesso, totalItens, msgTentativa);
                    setTimeout(executarLote, segEspera * 1000);
                    return;
                }

                // Esgotou tentativas automaticas: entra em modo de recuperacao com opcoes sem perda de dados
                var loteFalho = lotes[indiceLoteAtual];
                var detalheErro = (resp && resp.timedout) ? "Tempo de conexao com o servidor expirou." : "O servidor retornou codigo de erro ou rejeitou a gravacao.";

                modalProgresso.modoRecuperacao(
                    indiceLoteAtual + 1,
                    totalLotes,
                    itensSalvosComSucesso,
                    totalItens,
                    detalheErro
                );

                modalProgresso.onTentarNovamente = function() {
                    tentativasLoteAtual = 0;
                    modalProgresso.retomarProcessamento();
                    executarLote();
                };

                modalProgresso.onPularLote = function() {
                    lotesPulados.push(loteFalho);
                    indiceLoteAtual++;
                    tentativasLoteAtual = 0;
                    modalProgresso.retomarProcessamento();
                    executarLote();
                };

                modalProgresso.onPausarManter = function() {
                    modalProgresso.fechar();
                    var pendentes = totalItens - itensSalvosComSucesso;
                    var msgPausa = "Processamento pausado. <b>" + itensSalvosComSucesso + "</b> itens foram salvos com sucesso e removidos da tela.<br><br>Os <b>" + pendentes + "</b> itens restantes continuam na tela para que voce nao perca suas alteracoes. Voce pode clicar em 'Concluir' novamente quando o servidor estabilizar.";
                    if (window.GMF && window.GMF.servico && window.GMF.servico.Util && window.GMF.servico.Util.Funcoes) {
                        window.GMF.servico.Util.Funcoes.customMessageBox("Pausado com Seguranca", msgPausa, Ext.MessageBox.INFO);
                    } else {
                        Ext.Msg.alert("Pausado com Seguranca", msgPausa);
                    }
                };
            }
        });
    }

    executarLote();
}


// Hook nos controllers e views de Manutenção de Datas
function hookControllerManutencaoDeDatas() {
    if (!window.GMF || !window.GMF.controller || !window.GMF.controller.dominio || !window.GMF.controller.dominio.MovimentacaoDeEntradaESaida) return;
    var mov = window.GMF.controller.dominio.MovimentacaoDeEntradaESaida;
    if (mov.ManutencaoDeDatas && mov.ManutencaoDeDatas.ControllerDeManutencaoDeDatas && mov.ManutencaoDeDatas.ControllerDeManutencaoDeDatas.prototype) {
        var proto = mov.ManutencaoDeDatas.ControllerDeManutencaoDeDatas.prototype;
        // Hook no acaoSalvar (Botao Concluir do Passo 3) -> Processamento em Lotes com Barra de Progresso Real
        // Blindagem do Passo 4 contra travamento por full-scan na tabela de logs
        if (proto.criarJanelaDeLogDelteracoes && !proto.criarJanelaDeLogDelteracoes._agHooked) {
            var origCriarLog = proto.criarJanelaDeLogDelteracoes;
            proto.criarJanelaDeLogDelteracoes = function(b) {
                if (!this.idsLogAlteracoes || (Array.isArray(this.idsLogAlteracoes) && this.idsLogAlteracoes.length === 0)) {
                    this.idsLogAlteracoes = '0';
                }
                return origCriarLog.apply(this, arguments);
            };
            proto.criarJanelaDeLogDelteracoes._agHooked = true;
        }

        if (proto.acaoSalvar && !proto.acaoSalvar._agHooked) {
            proto.acaoSalvar = function(b) {
                window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = this;
                return executarSalvarManutencaoEmLotes(this, b);
            };
            proto.acaoSalvar._agHooked = true;
        }

        if (proto.criarJanelaDeParametros && !proto.criarJanelaDeParametros._agHooked) {
            var origCriar = proto.criarJanelaDeParametros;
            proto.criarJanelaDeParametros = function(a) {
                window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = this;
                if (a && a.model && a.model.data) {
                    if (!a.model.data.DataInicial) a.model.data.DataInicial = new Date(2020, 0, 1);
                    if (!a.model.data.DataFinal) a.model.data.DataFinal = new Date(2030, 0, 1);
                    if (!a.model.data.PerfilTMV) a.model.data.PerfilTMV = 'VDA0601';
                    if (!a.model.data.IdDoTipoDeMovimento) a.model.data.IdDoTipoDeMovimento = 'I507';
                }
                var f = origCriar.apply(this, arguments);
                setTimeout(preencherDatasPadraoManutencaoDeDatas, 20);
                setTimeout(preencherDatasPadraoManutencaoDeDatas, 80);
                setTimeout(preencherDatasPadraoManutencaoDeDatas, 200);
                setTimeout(preencherDatasPadraoManutencaoDeDatas, 500);
                return f;
            };
            proto.criarJanelaDeParametros._agHooked = true;
        }

        // Hook na abertura do modal "Alteração de Datas"
        if (proto.botaoDeAcaoDoAssistente && !proto.botaoDeAcaoDoAssistente._agHooked) {
            var origBotaoAcao = proto.botaoDeAcaoDoAssistente;
            proto.botaoDeAcaoDoAssistente = function(a) {
                var ret = origBotaoAcao.apply(this, arguments);
                setTimeout(configurarJanelasAlteracaoDatasManutencao, 10);
                setTimeout(configurarJanelasAlteracaoDatasManutencao, 50);
                setTimeout(configurarJanelasAlteracaoDatasManutencao, 150);
                setTimeout(configurarJanelasAlteracaoDatasManutencao, 300);
                return ret;
            };
            proto.botaoDeAcaoDoAssistente._agHooked = true;
        }

        // Hook na abertura do passo 3 (Confirmação de Itens Selecionados)
                // Hook na abertura do passo 2 (Selecao de Itens)
        if (proto.criarJanelaDeSelecaoDeDocumentosParaManutencaoDeDatas && !proto.criarJanelaDeSelecaoDeDocumentosParaManutencaoDeDatas._agHooked) {
            var origCriarSel = proto.criarJanelaDeSelecaoDeDocumentosParaManutencaoDeDatas;
            proto.criarJanelaDeSelecaoDeDocumentosParaManutencaoDeDatas = function(a) {
                window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = this;
                var ret = origCriarSel.apply(this, arguments);
                var ctrl = this;
                setTimeout(function() {
                    var grid = obterGridSelecaoManutencaoDatas();
                    if (grid) {
                        grid._controllerManutencao = ctrl;
                        configurarGridSelecaoManutencaoDatas(grid);
                    }
                }, 30);
                setTimeout(function() {
                    var grid = obterGridSelecaoManutencaoDatas();
                    if (grid) {
                        grid._controllerManutencao = ctrl;
                        configurarGridSelecaoManutencaoDatas(grid);
                    }
                }, 150);
                return ret;
            };
            proto.criarJanelaDeSelecaoDeDocumentosParaManutencaoDeDatas._agHooked = true;
        }

        if (proto.criarJanelaDeConfirmacao && !proto.criarJanelaDeConfirmacao._agHooked) {
            var origCriarConf = proto.criarJanelaDeConfirmacao;
            proto.criarJanelaDeConfirmacao = function(b) {
                window.__ULTIMO_CONTROLLER_MANUTENCAO_DATAS = this;
                var ret = origCriarConf.apply(this, arguments);
                var ctrl = this;
                setTimeout(function() {
                    var grid = obterGridConfirmacaoManutencaoDatas();
                    if (grid) {
                        grid._controllerManutencao = ctrl;
                        configurarGridConfirmacaoManutencaoDatas(grid);
                    }
                }, 30);
                setTimeout(function() {
                    var grid = obterGridConfirmacaoManutencaoDatas();
                    if (grid) {
                        grid._controllerManutencao = ctrl;
                        configurarGridConfirmacaoManutencaoDatas(grid);
                    }
                }, 150);
                setTimeout(function() {
                    var grid = obterGridConfirmacaoManutencaoDatas();
                    if (grid) {
                        grid._controllerManutencao = ctrl;
                        configurarGridConfirmacaoManutencaoDatas(grid);
                    }
                }, 400);
                return ret;
            };
            proto.criarJanelaDeConfirmacao._agHooked = true;
        }
    }
}

function hookViewParametrosManutencaoDeDatas() {
    if (!window.GMF || !window.GMF.view || !window.GMF.view.dominio || !window.GMF.view.dominio.MovimentacaoDeEntradaESaida) return;
    var mov = window.GMF.view.dominio.MovimentacaoDeEntradaESaida;
    if (mov.ManutencaoDeDatas && mov.ManutencaoDeDatas.EditViewDeParametrosManutencaoDeDatas && mov.ManutencaoDeDatas.EditViewDeParametrosManutencaoDeDatas.prototype) {
        var proto = mov.ManutencaoDeDatas.EditViewDeParametrosManutencaoDeDatas.prototype;
        if (!proto._agHooked) {
            var origInit = proto.initComponent;
            proto.initComponent = function() {
                var ret = origInit.apply(this, arguments);
                this.on('afterrender', function() {
                    setTimeout(preencherDatasPadraoManutencaoDeDatas, 10);
                    setTimeout(preencherDatasPadraoManutencaoDeDatas, 80);
                    setTimeout(preencherDatasPadraoManutencaoDeDatas, 250);
                });
                return ret;
            };
            proto._agHooked = true;
        }
    }
}

function hookViewSelecaoDocumentosManutencaoDeDatas() {
    if (!window.GMF || !window.GMF.view || !window.GMF.view.dominio || !window.GMF.view.dominio.MovimentacaoDeEntradaESaida) return;
    var mov = window.GMF.view.dominio.MovimentacaoDeEntradaESaida;
    if (mov.ManutencaoDeDatas && mov.ManutencaoDeDatas.ListViewDeSelecaoDeDocumentosParaManutencaoDeDatas && mov.ManutencaoDeDatas.ListViewDeSelecaoDeDocumentosParaManutencaoDeDatas.prototype) {
        var proto = mov.ManutencaoDeDatas.ListViewDeSelecaoDeDocumentosParaManutencaoDeDatas.prototype;
        if (!proto._agHookedConfig) {
            var origInit = proto.initComponent;
            proto.initComponent = function() {
                var valorSalvo = parseInt(sessionStorage.getItem('MANUTENCAO_DATAS_PAGE_SIZE') || localStorage.getItem('MANUTENCAO_DATAS_PAGE_SIZE'), 10);
                var opcoesValidas = [30, 50, 100, 150, 200, 500];
                var tamanhoPadrao = opcoesValidas.indexOf(valorSalvo) !== -1 ? valorSalvo : 30;
                this.pageSize = tamanhoPadrao;

                var me = this;
                var origCallParent = this.callParent;
                var ret;

                this.callParent = function(args) {
                    if (Array.isArray(me.columns)) {
                        me.columns = transformarDefinicaoColunasManutencaoDatas(me.columns);
                        me._agColunasReorganizadas = true;
                    }
                    if (me.selModel) {
                        me.selModel.headerWidth = 28;
                        if (typeof me.selModel.getHeaderConfig === 'function' && !me.selModel._agHeaderCfgWrapped) {
                            var origGetHeaderCfg = me.selModel.getHeaderConfig;
                            me.selModel.getHeaderConfig = function() {
                                var cfg = origGetHeaderCfg.apply(this, arguments);
                                if (cfg && typeof cfg === 'object') {
                                    cfg.width = 28;
                                    cfg.minWidth = 26;
                                    cfg.maxWidth = 36;
                                }
                                return cfg;
                            };
                            me.selModel._agHeaderCfgWrapped = true;
                        }
                    }
                    return origCallParent.apply(me, arguments);
                };

                try {
                    ret = origInit.apply(this, arguments);
                } finally {
                    this.callParent = origCallParent;
                }

                if (this.store) {
                    this.store.pageSize = tamanhoPadrao;
                    if (this.store.proxy) {
                        this.store.proxy.extraParams = this.store.proxy.extraParams || {};
                        this.store.proxy.extraParams.limit = tamanhoPadrao;
                    }
                }

                this.on('afterrender', function() {
                    configurarGridSelecaoManutencaoDatas(this);
                    var gridSelf = this;
                    setTimeout(function() { configurarGridSelecaoManutencaoDatas(gridSelf); }, 80);
                    setTimeout(function() { configurarGridSelecaoManutencaoDatas(gridSelf); }, 300);
                });
                return ret;
            };
            proto._agHookedConfig = true;
        }
    }
}

// Hook da aba de confirmacao (Manutencao de Datas)

function hookViewConfirmacaoDocumentosManutencaoDeDatas() {
    if (!window.GMF || !window.GMF.view || !window.GMF.view.dominio || !window.GMF.view.dominio.MovimentacaoDeEntradaESaida) return;
    var mov = window.GMF.view.dominio.MovimentacaoDeEntradaESaida;
    if (mov.ManutencaoDeDatas && mov.ManutencaoDeDatas.ListViewDeConfirmacaoDeDocumentosParaManutencaoDeDatas && mov.ManutencaoDeDatas.ListViewDeConfirmacaoDeDocumentosParaManutencaoDeDatas.prototype) {
        var proto = mov.ManutencaoDeDatas.ListViewDeConfirmacaoDeDocumentosParaManutencaoDeDatas.prototype;
        if (!proto._agHookedConfig) {
            var origInit = proto.initComponent;
            proto.initComponent = function() {
                var ret = origInit.apply(this, arguments);
                this.on('afterrender', function() {
                    configurarGridConfirmacaoManutencaoDatas(this);
                    var me = this;
                    setTimeout(function() { configurarGridConfirmacaoManutencaoDatas(me); }, 80);
                    setTimeout(function() { configurarGridConfirmacaoManutencaoDatas(me); }, 300);
                });
                return ret;
            };
            proto._agHookedConfig = true;
        }
    }
}

function hookHistoricoManutencaoDeDatas() {
    if (!window.GMF) return;

    try {
        var histStoreProto = window.GMF.store &&
            window.GMF.store.dominio &&
            window.GMF.store.dominio.MovimentacaoDeEntradaESaida &&
            window.GMF.store.dominio.MovimentacaoDeEntradaESaida.HistoricoDeManutencaoDeDatas &&
            window.GMF.store.dominio.MovimentacaoDeEntradaESaida.HistoricoDeManutencaoDeDatas.StoreDeLogParaHistoricoDeManutencaoDeDatas &&
            window.GMF.store.dominio.MovimentacaoDeEntradaESaida.HistoricoDeManutencaoDeDatas.StoreDeLogParaHistoricoDeManutencaoDeDatas.prototype;

        if (histStoreProto) {
            histStoreProto.remoteSort = false;
            histStoreProto.pageSize = AG_HIST_PAGE_SIZE;
            if (!histStoreProto._agHistStoreHooked) {
                var origStoreCtor = histStoreProto.constructor;
                histStoreProto.constructor = function() {
                    var ret = origStoreCtor.apply(this, arguments);
                    try {
                        this.remoteSort = false;
                        this.pageSize = AG_HIST_PAGE_SIZE;
                        if (this.proxy) {
                            this.proxy.extraParams = this.proxy.extraParams || {};
                            this.proxy.extraParams.limit = AG_HIST_PAGE_SIZE;
                        }
                    } catch (e) {}
                    return ret;
                };
                histStoreProto._agHistStoreHooked = true;
            }
        }
    } catch (e) {}

    try {
        var histViewNs = window.GMF.view &&
            window.GMF.view.dominio &&
            window.GMF.view.dominio.MovimentacaoDeEntradaESaida &&
            window.GMF.view.dominio.MovimentacaoDeEntradaESaida.HistoricoDeManutencaoDeDatas;

        if (histViewNs && histViewNs.ListViewDeHistoricoDeManutencaoDatas && histViewNs.ListViewDeHistoricoDeManutencaoDatas.prototype) {
            var gridProto = histViewNs.ListViewDeHistoricoDeManutencaoDatas.prototype;
            gridProto.remoteSort = false;
            gridProto.pageSize = AG_HIST_PAGE_SIZE;
            if (!gridProto._agHistGridHooked) {
                var origGridInit = gridProto.initComponent;
                gridProto.initComponent = function() {
                    this.remoteSort = false;
                    this.pageSize = AG_HIST_PAGE_SIZE;

                    var origCallParent = this.callParent;
                    this.callParent = function() {
                        this.remoteSort = false;
                        this.pageSize = AG_HIST_PAGE_SIZE;
                        if (Array.isArray(this.columns)) {
                            this.columns = transformarDefinicaoColunasHistoricoDatas(this.columns);
                            this._agHistColunasReconfiguradas = true;
                        }
                        if (this.store) {
                            this.store.remoteSort = false;
                            this.store.pageSize = AG_HIST_PAGE_SIZE;
                            if (this.store.proxy) {
                                this.store.proxy.extraParams = this.store.proxy.extraParams || {};
                                this.store.proxy.extraParams.limit = AG_HIST_PAGE_SIZE;
                            }
                        }
                        return origCallParent ? origCallParent.apply(this, arguments) : undefined;
                    };

                    var ret;
                    try {
                        ret = origGridInit.apply(this, arguments);
                    } finally {
                        this.callParent = origCallParent;
                    }

                    configurarOrdenacaoGridHistoricoDatas(this);
                    this.on('afterrender', function() {
                        configurarGridHistoricoManutencaoDatas(this);
                        var me = this;
                        setTimeout(function() { configurarGridHistoricoManutencaoDatas(me); }, 80);
                        setTimeout(function() { configurarGridHistoricoManutencaoDatas(me); }, 300);
                    });
                    return ret;
                };
                gridProto._agHistGridHooked = true;
            }
        }
    } catch (e) {}
}

// Hook global no Ext.window.Window.prototype.show para capturar a abertura de modais instantaneamente
function hookJanelaExtJSNovaOperacao() {
    if (!window.Ext) return;
    var protos = [];
    if (window.Ext.window && window.Ext.window.Window && window.Ext.window.Window.prototype) {
        protos.push(window.Ext.window.Window.prototype);
    }
    if (window.Ext.Window && window.Ext.Window.prototype && protos.indexOf(window.Ext.Window.prototype) === -1) {
        protos.push(window.Ext.Window.prototype);
    }

    protos.forEach(function(winProto) {
        if (!winProto || winProto._agModalShowHooked) return;
        var origWinShow = winProto.show;
        winProto.show = function() {
            var win = this;
            try {
                // 1. Nova Operação: Foco no campo Posto
                var lk = win.down ? (
                    win.down('[itemid=lkPostoTrabalho]') || 
                    win.down('[itemid=lkPostoTrabalhoDoc]') || 
                    win.down('LookupDePostoDeTrabalho') ||
                    win.down('[name=postoTrabalho]')
                ) : null;
                if (lk) {
                    var cp = lk.down ? (lk.down('[itemid=campoDePesquisa]') || lk.down('campoDePesquisa')) : null;
                    win.defaultFocus = cp || lk;
                }

                // 2. Controle de Produção (Liberação): Foco no botão Autorizar
                if (ehJanelaLiberacaoControleProducao(win)) {
                    var btnAut = win.down ? (
                        win.down('button[text=Autorizar]') || 
                        (win.query && win.query('button').find(function(b) { return b.text && b.text.trim() === 'Autorizar'; }))
                    ) : null;
                    if (btnAut) {
                        win.defaultFocus = btnAut;
                    }
                }
            } catch(e) {}

            var ret = origWinShow.apply(this, arguments);

            try {
                // Pós-show Nova Operação
                setTimeout(function() {
                    if (win && !win.isDestroyed && (win.down('[itemid=lkPostoTrabalho]') || win.down('[itemid=lkPostoTrabalhoDoc]') || win.down('LookupDePostoDeTrabalho') || win.down('[name=postoTrabalho]'))) {
                        configurarJanelaNovaOperacao(win);
                    }
                }, 10);

                // Pós-show Controle de Produção (Liberação)
                if (ehJanelaLiberacaoControleProducao(win)) {
                    configurarJanelaLiberacaoControleProducao(win);
                    setTimeout(function() { configurarJanelaLiberacaoControleProducao(win); }, 15);
                    setTimeout(function() { configurarJanelaLiberacaoControleProducao(win); }, 50);
                    setTimeout(function() { configurarJanelaLiberacaoControleProducao(win); }, 150);
                    setTimeout(function() { configurarJanelaLiberacaoControleProducao(win); }, 300);
                }

                // Pós-show Alteração de Datas (Manutenção de Datas)
                if (ehJanelaAlteracaoDatasManutencao(win)) {
                    configurarJanelaAlteracaoDatasManutencao(win);
                    setTimeout(function() { configurarJanelaAlteracaoDatasManutencao(win); }, 15);
                    setTimeout(function() { configurarJanelaAlteracaoDatasManutencao(win); }, 50);
                    setTimeout(function() { configurarJanelaAlteracaoDatasManutencao(win); }, 150);
                    setTimeout(function() { configurarJanelaAlteracaoDatasManutencao(win); }, 300);
                }

                // Pós-show Selecionar Operações Anteriores (Dependências)
                if (ehJanelaOperacoesAnteriores(win)) {
                    configurarJanelaOperacoesAnteriores(win);
                    setTimeout(function() { configurarJanelaOperacoesAnteriores(win); }, 20);
                    setTimeout(function() { configurarJanelaOperacoesAnteriores(win); }, 80);
                }

                // Pós-show Copiar Sequência de Operações (filtrar inativos)
                if (ehJanelaCopiarSequencia(win)) {
                    configurarJanelaCopiarSequencia(win);
                    setTimeout(function() { configurarJanelaCopiarSequencia(win); }, 20);
                    setTimeout(function() { configurarJanelaCopiarSequencia(win); }, 80);
                }
            } catch(e) {}

            return ret;
        };
        winProto._agModalShowHooked = true;
    });
}

// --------------------------------------------------------------------------
// 7. Patches Estruturais do ExtJS e Monitor Contínuo
// --------------------------------------------------------------------------

function aplicarPatchesEstruturaisExtJS() {
    if (!window.Ext) return;

    try {
        injetarEstilosPersonalizados();
        removerBotaoFlutuante();
        hookCustomMessageBox();

        // A. Hotfix direto no bug do ExtJS 4.1.1 (ext-all-debug.js linha 12910 - Ext.DomHelper.doInsert)
        const domHelper = window.Ext.DomHelper || (window.Ext.dom && window.Ext.dom.Helper && window.Ext.dom.Helper.prototype);
        if (domHelper && typeof domHelper.doInsert === 'function' && !domHelper.doInsert._corrigido) {
            const originalDoInsert = domHelper.doInsert;
            const safeDoInsert = function(el, o, returnElement, pos, sibling, append) {
                if (!el) return null;
                try {
                    var targetDom = (el && el.dom) ? el.dom : (window.Ext.getDom ? window.Ext.getDom(el) : el);
                    if (!targetDom) return null;
                    if (!targetDom.parentNode && sibling !== 'firstChild' && !append) return null;
                    return originalDoInsert.call(this, targetDom, o, returnElement, pos, sibling, append);
                } catch (err) {
                    console.warn('[ERP Optimizer] Interceptou erro do ExtJS no doInsert:', err);
                    return null;
                }
            };
            safeDoInsert._corrigido = true;
            domHelper.doInsert = safeDoInsert;
            if (window.Ext.DomHelper) window.Ext.DomHelper.doInsert = safeDoInsert;
            if (window.Ext.dom && window.Ext.dom.Helper && window.Ext.dom.Helper.prototype) {
                window.Ext.dom.Helper.prototype.doInsert = safeDoInsert;
            }
        }

        // A2. Hotfix direto no bug do Ext.LoadMask do ExtJS 4.1.1 (ext-all-debug.js linha 62204)
        // Evita erro fatal "Cannot read properties of undefined (reading 'componentLayoutCounter')" e destravamento do botão Buscar
        if (window.Ext && window.Ext.LoadMask && window.Ext.LoadMask.prototype) {
            var lmProto = window.Ext.LoadMask.prototype;
            if (!lmProto._safeLoadMaskHooked) {
                var origOnBeforeLoad = lmProto.onBeforeLoad;
                lmProto.onBeforeLoad = function() {
                    var me = this;
                    var owner = me.getOwner ? me.getOwner() : (me.ownerCt || me.floatParent);
                    if (!owner || me.isDestroyed || owner.isDestroyed) {
                        return;
                    }
                    try {
                        return origOnBeforeLoad.apply(this, arguments);
                    } catch(err) {
                        console.warn('[ERP Optimizer] Erro prevenido em LoadMask.onBeforeLoad:', err);
                    }
                };

                var origMaybeShow = lmProto.maybeShow;
                lmProto.maybeShow = function() {
                    var me = this;
                    var owner = me.getOwner ? me.getOwner() : (me.ownerCt || me.floatParent);
                    if (!owner || me.isDestroyed || owner.isDestroyed) {
                        return;
                    }
                    try {
                        return origMaybeShow.apply(this, arguments);
                    } catch(err) {
                        console.warn('[ERP Optimizer] Erro prevenido em LoadMask.maybeShow:', err);
                    }
                };

                lmProto._safeLoadMaskHooked = true;
            }
        }

        // B. Bloqueio TOTAL preventivo no Ext.defer e Ext.Function.defer contra criação de botões pesados pelo ERP
        function criarInterceptorDefer(orig) {
            if (!orig || typeof orig !== 'function') return orig;
            return function(fn, millis, scope, args) {
                if (typeof fn === 'function') {
                    try {
                        var s = fn.toString();
                        if (s.indexOf('Finalizar') !== -1 && (s.indexOf('Button') !== -1 || s.indexOf('button') !== -1 || s.indexOf('LookupDeMotivo') !== -1)) {
                            return 0; // Cancela e impede a criação de 500 botões ExtJS pesados
                        }
                        if (s.indexOf('progressbar') !== -1 || s.indexOf('StatusApontamento') !== -1) {
                            return 0; // Cancela e impede a criação de 500 barras de progresso ExtJS pesadas
                        }
                    } catch(e) {}
                }
                return orig.apply(this, arguments);
            };
        }

        if (window.Ext.defer && !window.Ext.defer._interceptorBotoesFinalizar) {
            window.Ext.defer = criarInterceptorDefer(window.Ext.defer);
            window.Ext.defer._interceptorBotoesFinalizar = true;
        }
        if (window.Ext.Function && window.Ext.Function.defer && !window.Ext.Function.defer._interceptorBotoesFinalizar) {
            window.Ext.Function.defer = criarInterceptorDefer(window.Ext.Function.defer);
            window.Ext.Function.defer._interceptorBotoesFinalizar = true;
        }

        // C. Hook ultra-rápido no Ext.view.Table (refresh e renderCell) para interceptar antes de desenhar qualquer linha
        // C. Hook ultra-rápido no Ext.view.Table (refresh e renderCell) para interceptar antes de desenhar qualquer linha
        if (window.Ext.view && window.Ext.view.Table) {
            var tableProto = window.Ext.view.Table.prototype;

            if (tableProto.refresh && !tableProto._agRefreshHooked) {
                var origRefresh = tableProto.refresh;
                tableProto.refresh = function() {
                    try {
                        var view = this;
                        var grid = obterGridDaView(view);
                        // Otimiza colunas ESTRITAMENTE para o grid de Produção
                        if (grid && isGridDeProducao(grid)) {
                            var hCt = view.headerCt;
                            if (hCt) {
                                var cols = (typeof hCt.getGridColumns === 'function' ? hCt.getGridColumns() : null) || (hCt.items && hCt.items.items) || [];
                                for (var k = 0; k < cols.length; k++) {
                                    var cItem = cols[k];
                                    if (!cItem) continue;
                                    if (isColunaDoBotaoFinalizar(cItem, grid)) {
                                        if (cItem.renderer !== renderizarBotaoFinalizarInline) {
                                            if (!cItem._origRendererSalvo) {
                                                cItem._origRendererSalvo = true;
                                                cItem.origRenderer = cItem.renderer;
                                            }
                                            cItem._headerOriginal = cItem._headerOriginal || cItem.text || cItem.header;
                                            if (typeof cItem.setText === 'function') {
                                                cItem.setText('Ação');
                                            } else {
                                                cItem.text = 'Ação';
                                                cItem.header = 'Ação';
                                            }
                                            cItem.renderer = renderizarBotaoFinalizarInline;
                                            cItem._rendererOtimizadoFinalizar = true;
                                        }
                                    } else if (isColunaDeApontamento(cItem, grid)) {
                                        if (cItem.renderer !== renderizarProgressBarInline) {
                                            if (!cItem._origRendererSalvo) {
                                                cItem._origRendererSalvo = true;
                                                cItem.origRenderer = cItem.renderer;
                                            }
                                            cItem.renderer = renderizarProgressBarInline;
                                            cItem._rendererOtimizadoProgressBar = true;
                                        }
                                    }
                                }
                            }
                        } else if (view.headerCt) {
                            // Se for outro grid (ex: Dados de Apontamento ou Sequência de Operações), garante que nenhuma coluna foi contaminada
                            var otherCols = (typeof view.headerCt.getGridColumns === 'function' ? view.headerCt.getGridColumns() : null) || (view.headerCt.items && view.headerCt.items.items) || [];
                            for (var oc = 0; oc < otherCols.length; oc++) {
                                var oCol = otherCols[oc];
                                if (!oCol) continue;
                                var oDIndex = String(oCol.dataIndex || '').trim();
                                if (oDIndex === 'Acao') {
                                    if (oCol.renderer === renderizarBotaoFinalizarInline || oCol._rendererOtimizadoFinalizar) {
                                        delete oCol._rendererOtimizadoFinalizar;
                                        if (oCol.origRenderer && oCol.origRenderer !== renderizarBotaoFinalizarInline) {
                                            oCol.renderer = oCol.origRenderer;
                                        } else {
                                            delete oCol.renderer;
                                            oCol.renderer = null;
                                        }
                                        if (typeof oCol.setText === 'function') oCol.setText('Ação');
                                        else { oCol.text = 'Ação'; oCol.header = 'Ação'; }
                                    }
                                } else if (oCol.renderer === renderizarBotaoFinalizarInline || oCol._rendererOtimizadoFinalizar) {
                                    delete oCol._rendererOtimizadoFinalizar;
                                    var oColTxt = String(oCol.text || oCol.header || '').trim();
                                    if (oColTxt === 'Dependências' || oColTxt === 'Dependencias' || (typeof window.formatarDependencias === 'function')) {
                                        oCol.renderer = window.formatarDependencias || oCol.origRenderer;
                                        if (typeof oCol.setText === 'function') oCol.setText('Dependências');
                                        else { oCol.text = 'Dependências'; oCol.header = 'Dependências'; }
                                    } else if (oCol.origRenderer && oCol.origRenderer !== renderizarBotaoFinalizarInline) {
                                        oCol.renderer = oCol.origRenderer;
                                    } else {
                                        delete oCol.renderer;
                                        oCol.renderer = null;
                                    }
                                }
                                if (oCol.renderer === renderizarProgressBarInline || oCol._rendererOtimizadoProgressBar) {
                                    delete oCol._rendererOtimizadoProgressBar;
                                    if (oCol.origRenderer && oCol.origRenderer !== renderizarProgressBarInline) {
                                        oCol.renderer = oCol.origRenderer;
                                    } else {
                                        delete oCol.renderer;
                                        oCol.renderer = null;
                                    }
                                }
                            }
                        }
                    } catch(e) {}
                    return origRefresh.apply(this, arguments);
                };
                tableProto._agRefreshHooked = true;
            }

            if (tableProto.renderCell && !tableProto._agRenderCellHooked) {
                var origRenderCell = tableProto.renderCell;
                tableProto.renderCell = function(column, record, recordIndex, rowIndex, columnIndex, out) {
                    if (column && !column._rendererOtimizadoFinalizar && !column._rendererOtimizadoProgressBar) {
                        var grid = obterGridDaView(this) || column.grid || (column.up && column.up('grid'));
                        if (grid && isGridDeProducao(grid)) {
                            if (isColunaDoBotaoFinalizar(column, grid)) {
                                if (column.renderer !== renderizarBotaoFinalizarInline) {
                                    if (!column._origRendererSalvo) {
                                        column._origRendererSalvo = true;
                                        column.origRenderer = column.renderer;
                                    }
                                    column.renderer = renderizarBotaoFinalizarInline;
                                    column._rendererOtimizadoFinalizar = true;
                                }
                            } else if (isColunaDeApontamento(column, grid)) {
                                if (column.renderer !== renderizarProgressBarInline) {
                                    if (!column._origRendererSalvo) {
                                        column._origRendererSalvo = true;
                                        column.origRenderer = column.renderer;
                                    }
                                    column.renderer = renderizarProgressBarInline;
                                    column._rendererOtimizadoProgressBar = true;
                                }
                            }
                        }
                    }
                    return origRenderCell.apply(this, arguments);
                };
                tableProto._agRenderCellHooked = true;
            }
        }

        // C. Força Store de Produção a sempre usar pageSize = 500 no prototype
        if (window.GMF && window.GMF.store && window.GMF.store.dominio && window.GMF.store.dominio.Industria && window.GMF.store.dominio.Industria.StoreDePainelDeControleDeProducao) {
            window.GMF.store.dominio.Industria.StoreDePainelDeControleDeProducao.prototype.pageSize = 500;
            window.GMF.store.dominio.Industria.StoreDePainelDeControleDeProducao.prototype.remoteSort = false;
        }

        if (window.GMF && window.GMF.view && window.GMF.view.dominio && window.GMF.view.dominio.Industria && 
            window.GMF.view.dominio.Industria.PainelDeControleDeProducao && 
            window.GMF.view.dominio.Industria.PainelDeControleDeProducao.ListViewDePainelDeControleDeProducao) {
            window.GMF.view.dominio.Industria.PainelDeControleDeProducao.ListViewDePainelDeControleDeProducao.prototype.sortableColumns = true;
        }

        // C. Intercepta acaoExecutar (Buscar) para sempre usar 500 registros, preenche datas ao abrir e desativa polling na raiz
        if (window.GMF && window.GMF.controller && window.GMF.controller.dominio && window.GMF.controller.dominio.Industria && window.GMF.controller.dominio.Industria.ControllerDePainelDeControleDeProducao) {
            var ctrlProto = window.GMF.controller.dominio.Industria.ControllerDePainelDeControleDeProducao.prototype;
            
            if (!ctrlProto.criarJanela._autoDatasInterceptado) {
                var origCriarJanela = ctrlProto.criarJanela;
                ctrlProto.criarJanela = function() {
                    var res = origCriarJanela.apply(this, arguments);
                    try {
                        var grid = res && res.down ? res.down("[itemid=listOrdensDeProducaoParaControle]") : null;
                        if (grid) {
                            sincronizarGridPara500(grid);
                            otimizarColunasGrid(grid);
                            configurarOrdenacaoGridProducao(grid);
                        }
                        setTimeout(preencherDatasPadraoProducao, 80);
                        setTimeout(preencherDatasPadraoProducao, 250);
                        setTimeout(preencherDatasPadraoProducao, 600);
                        setTimeout(preencherDatasPadraoProducao, 1200);
                    } catch(e) {}
                    return res;
                };
                ctrlProto.criarJanela._autoDatasInterceptado = true;
            }

            if (!ctrlProto.iniciaPolling._desativadoExtensao) {
                ctrlProto.iniciaPolling = function() {
                    console.info('[ERP Optimizer] Auto-refresh de 30s desativado na raiz com sucesso.');
                };
                ctrlProto.iniciaPolling._desativadoExtensao = true;
            }

            if (ctrlProto.acaoExecutar && !ctrlProto.acaoExecutar._interceptado500) {
                var origAcaoExecutar = ctrlProto.acaoExecutar;
                ctrlProto.acaoExecutar = function(a, r) {
                    // Se for chamada com r === true (refresh de fundo ou pós-operação)
                    if (r === true) {
                        var tempoDesdeOperacao = Date.now() - (window.__ERP_EM_OPERACAO_PRODUCAO || 0);
                        if (tempoDesdeOperacao < 60000) {
                            console.info('[ERP Optimizer] Refresh pós-operação de produção permitido.');
                            window.__ERP_CACHE_LIBERACAO = null;
                        } else {
                            const bloquearAutoRefresh = (sessionStorage.getItem('BLOQUEAR_AUTO_REFRESH_OP') ?? localStorage.getItem('BLOQUEAR_AUTO_REFRESH_OP')) !== 'false';
                            if (bloquearAutoRefresh) {
                                console.info('[ERP Optimizer] Auto-refresh periódico de 30s prevenido com sucesso.');
                                return;
                            }
                        }
                    }

                    // Impede buscas simultâneas ou sobreposição de busca enquanto uma carga estiver em andamento
                    if (window.__ERP_BUSCA_EM_ANDAMENTO) {
                        mostrarToastNotificacao('Aguarde a busca atual ser concluída...', '#d97706');
                        console.warn('[ERP Optimizer] Busca ignorada pois já existe uma consulta ativa em andamento.');
                        return;
                    }

                    // Registra que a busca foi disparada explicitamente (manual ou pós-ação)
                    window.__ERP_ULTIMO_ACAO_EXECUTAR = Date.now();
                    ultimoMomentoUsuario = Date.now();
                    try {
                        sessionStorage.setItem('ULTIMO_CLIQUE_MANUAL', String(Date.now()));
                    } catch(e) {}

                    try {
                        window.__ERP_CACHE_LIBERACAO = null;
                        otimizarColunasDeTodosOsGrids();
                        if (a && a.formulario) {
                            var grid = a.formulario.down("[itemid=listOrdensDeProducaoParaControle]");
                            if (grid) {
                                sincronizarGridPara500(grid);
                                otimizarColunasGrid(grid);
                                var view = grid.getView ? grid.getView() : null;
                                if (view && (!view.loadMask || view.loadMask.isDestroyed || (view.loadMask.getOwner && !view.loadMask.getOwner()))) {
                                    try {
                                        view.loadMask = Ext.create('Ext.LoadMask', view, {
                                            store: view.store || grid.getStore(),
                                            msg: view.loadingText || 'Carregando...'
                                        });
                                    } catch(e) {}
                                }
                            }
                        }
                    } catch(e) {}
                    return origAcaoExecutar.apply(this, arguments);
                };
                ctrlProto.acaoExecutar._interceptado500 = true;
            }
        }

        // D. Aplica correções exclusivamente no grid de produção ativo (e NUNCA em outros grids)
        var gridAtivo = obterGridProducaoAtivo();
        if (gridAtivo && isGridDeProducao(gridAtivo)) {
            atualizarElementosDoGrid(gridAtivo);
        }

        // D2. Remove imediatamente qualquer injeção indevida em grids de outras telas (ex: Lista de Itens)
        limparElementosInjetadosDeOutrosGrids();

        // D3. Hook para alternância de abas no Ext.tab.Panel
        if (window.Ext && window.Ext.tab && window.Ext.tab.Panel) {
            var tabProto = window.Ext.tab.Panel.prototype;
            if (!tabProto._agTabChangeHooked) {
                var origSetActiveTab = tabProto.setActiveTab;
                tabProto.setActiveTab = function() {
                    var ret = origSetActiveTab.apply(this, arguments);
                    try {
                        setTimeout(function() {
                            limparElementosInjetadosDeOutrosGrids();
                            var g = obterGridProducaoAtivo();
                            if (g && isGridDeProducao(g)) {
                                atualizarElementosDoGrid(g);
                            }
                        }, 50);
                    } catch(e) {}
                    return ret;
                };
                tabProto._agTabChangeHooked = true;
            }
        }

        // E. Preenche automaticamente as datas de produção (01/01/2020 a 01/01/2030)
        preencherDatasPadraoProducao();

        // F. Remove qualquer resquício de botão flutuante
        removerBotaoFlutuante();

        // G. Auto-preenchimento da Descrição a partir do Posto na janela "Nova Operação"
        hookControllersDeSequenciaDeOperacao();
        hookJanelaExtJSNovaOperacao();
        configurarJanelasNovaOperacao();

        // H. Auto-preenchimento de datas e foco em "Autorizar" no Controle de Produção (Liberação de OP)
        hookControllerPainelControleProducao();
        configurarJanelasLiberacaoControleProducao();

        // I. Auto-preenchimento de datas na Manutenção de Datas (01/01/2020 a 01/01/2030)
        hookControllerManutencaoDeDatas();
        hookViewParametrosManutencaoDeDatas();
        preencherDatasPadraoManutencaoDeDatas();

        // J. Configuração de Busca e Paginação na Seleção de Itens da Manutenção de Datas
        hookViewSelecaoDocumentosManutencaoDeDatas();
        var gridMD = obterGridSelecaoManutencaoDatas();
        if (gridMD) {
            configurarGridSelecaoManutencaoDatas(gridMD);
        }

        // K. Janela "Alteração de Datas" (Espelhamento de datas e Motivo P4 padrão)
        configurarJanelasAlteracaoDatasManutencao();

        // L. Configuração da Confirmação de Itens da Manutenção de Datas (Filtro e Exclusão de Meses Anteriores)
        hookViewConfirmacaoDocumentosManutencaoDeDatas();
        var gridConf = obterGridConfirmacaoManutencaoDatas();
        if (gridConf) {
            configurarGridConfirmacaoManutencaoDatas(gridConf);
        }

        // M. Configuração do Histórico de Alterações de Datas (Ordenação local + Linha do Tempo)
        hookHistoricoManutencaoDeDatas();
        var gridHist = obterGridHistoricoManutencaoDatas();
        if (gridHist) {
            configurarGridHistoricoManutencaoDatas(gridHist);
        }

        // N. Janela "Selecionar Operações Anteriores" (Remoção sem vírgula / órfãs)
        configurarJanelasOperacoesAnteriores();

        // O. Toolbar "Corrigir Dependências", filtro de inativos ao Copiar e coluna "Operações" somente ativas na listagem
        configurarGridsOperacoesSequencia();
        configurarJanelasCopiarSequencia();
        configurarListViewsSequenciaDeOperacao();
    } catch(err) {
        // Silencioso para não gerar exceções não capturadas
    }
}

// Executa injeção de estilos, limpeza de outros grids e remoção de botão flutuante imediatamente
injetarEstilosPersonalizados();
removerBotaoFlutuante();
limparElementosInjetadosDeOutrosGrids();
aplicarPatchesEstruturaisExtJS();

const extJsInitializationMonitor = setInterval(() => {
    if (window.Ext && window.Ext.Ajax) {
        clearInterval(extJsInitializationMonitor);

        aplicarPatchesEstruturaisExtJS();
        setInterval(aplicarPatchesEstruturaisExtJS, 1500);

        window.Ext.Ajax.timeout = 300000;

        var idBuscaAtual = 0;
        var CHUNK_SIZE_SEGURO = 800; // Limite otimizado para acelerar em mais de 2.5x com total segurança contra maxJsonLength (2 MB)

        function obterOuCriarComponenteProgresso(topTb) {
            if (!topTb) return null;
            var comp = topTb.down ? topTb.down('#lblProgressoChunksTop') : null;
            if (!comp) {
                try {
                    comp = Ext.create('Ext.Component', {
                        itemId: 'lblProgressoChunksTop',
                        cls: 'ag-progresso-toolbar',
                        hidden: true,
                        html: ''
                    });
                    var chk = topTb.down ? topTb.down('#chkModoLiberacaoTop') : null;
                    if (chk) {
                        var idx = topTb.items.indexOf(chk);
                        topTb.insert(idx + 1, comp);
                    } else {
                        topTb.add(comp);
                    }
                    if (topTb.updateLayout) topTb.updateLayout();
                } catch(e) {}
            }
            return comp;
        }

        function removerBadgeProgresso() {
            try {
                var elAntigo = document.getElementById('erp-badge-progresso');
                if (elAntigo) elAntigo.remove();

                var grid = obterGridProducaoAtivo();
                if (grid) {
                    var topTb = grid.down ? grid.down('toolbar[dock="top"]') : null;
                    if (topTb) {
                        var comp = topTb.down ? topTb.down('#lblProgressoChunksTop') : null;
                        if (comp) {
                            comp.hide();
                            if (topTb.updateLayout) topTb.updateLayout();
                        }
                    }
                }
            } catch(e) {}
        }

        function bloquearInterfaceDuranteBusca(bloquear, isModoLiberacao) {
            window.__ERP_BUSCA_EM_ANDAMENTO = !!bloquear;

            try {
                if (!window.Ext || !window.Ext.ComponentQuery) return;

                if (bloquear) {
                    // Limpa timer failsafe anterior se houver
                    if (window.__ERP_FAILSAFE_BUSCA_TIMER) {
                        clearTimeout(window.__ERP_FAILSAFE_BUSCA_TIMER);
                        window.__ERP_FAILSAFE_BUSCA_TIMER = null;
                    }
                    // Failsafe de 15 segundos para desbloquear a interface automaticamente caso ocorra timeout silencioso
                    window.__ERP_FAILSAFE_BUSCA_TIMER = setTimeout(function() {
                        if (window.__ERP_BUSCA_EM_ANDAMENTO) {
                            console.warn('[ERP Optimizer] Failsafe: tempo limite atingido (15s), liberando interface.');
                            bloquearInterfaceDuranteBusca(false);
                            mostrarToastNotificacao('Tempo limite da busca atingido. Interface liberada.', '#d97706');
                        }
                    }, 15000);

                    // 1. Bloqueia o botão 'Buscar' da barra de ferramentas principal para evitar cliques sobrepostos
                    var botoesBuscar = window.Ext.ComponentQuery.query('button[text="Buscar"], button[text*="Buscar"], button[tooltip*="Buscar"], button[iconCls*="Pesquisar"]');
                    botoesBuscar.forEach(function(b) {
                        if (b && !b.isDestroyed && typeof b.setDisabled === 'function') {
                            b.setDisabled(true);
                        }
                    });

                    // 2. Se for Modo Liberação ativo, bloqueia os filtros e botões de lote
                    if (isModoLiberacao) {
                        var filtros = window.Ext.ComponentQuery.query('[itemid="filtrosParaConsultaProducao"]');
                        filtros.forEach(function(f) {
                            if (f && f.rendered && !f.isDestroyed) {
                                if (typeof f.mask === 'function') {
                                    f.mask('Buscando no banco de dados...');
                                } else if (typeof f.setDisabled === 'function') {
                                    f.setDisabled(true);
                                }
                            }
                        });

                        // Bloqueia outros botões da toolbar durante a busca
                        var btnsGrid = window.Ext.ComponentQuery.query('#btnOpsBloqueadasMRP, #btnFinalizarSelecionadasTop, #btnFinalizarSelecionadasPt');
                        btnsGrid.forEach(function(btn) {
                            if (btn && !btn.isDestroyed && typeof btn.setDisabled === 'function') {
                                btn.setDisabled(true);
                            }
                        });
                    }
                } else {
                    // DESBLOQUEIA TUDO
                    if (window.__ERP_FAILSAFE_BUSCA_TIMER) {
                        clearTimeout(window.__ERP_FAILSAFE_BUSCA_TIMER);
                        window.__ERP_FAILSAFE_BUSCA_TIMER = null;
                    }

                    // Habilita botões Buscar
                    var botoesBuscar = window.Ext.ComponentQuery.query('button[text="Buscar"], button[text*="Buscar"], button[tooltip*="Buscar"], button[iconCls*="Pesquisar"], button[action="buscar"], [itemid="btnBuscar"]');
                    botoesBuscar.forEach(function(b) {
                        if (b && !b.isDestroyed && typeof b.setDisabled === 'function') {
                            b.setDisabled(false);
                        }
                    });

                    // Desmascara e habilita Fieldset de Filtros
                    var filtros = window.Ext.ComponentQuery.query('[itemid="filtrosParaConsultaProducao"]');
                    filtros.forEach(function(f) {
                        if (f && f.rendered && !f.isDestroyed) {
                            if (typeof f.unmask === 'function') {
                                f.unmask();
                            }
                            if (typeof f.setDisabled === 'function') {
                                f.setDisabled(false);
                            }
                        }
                    });

                    // Garante que o checkbox do Modo Liberação esteja sempre habilitado e clicável
                    var chks = window.Ext.ComponentQuery.query('#chkModoLiberacaoTop');
                    chks.forEach(function(c) {
                        if (c && !c.isDestroyed && typeof c.setDisabled === 'function') {
                            c.setDisabled(false);
                        }
                    });

                    // Habilita botões de ação e MRP
                    var btnsGrid = window.Ext.ComponentQuery.query('#btnOpsBloqueadasMRP, #btnFinalizarSelecionadasTop, #btnFinalizarSelecionadasPt');
                    btnsGrid.forEach(function(btn) {
                        if (btn && !btn.isDestroyed && typeof btn.setDisabled === 'function') {
                            btn.setDisabled(false);
                        }
                    });

                    // Remove máscaras pendentes do grid
                    try {
                        var grid = obterGridProducaoAtivo();
                        if (grid) {
                            if (grid.loadMask && typeof grid.loadMask.hide === 'function') grid.loadMask.hide();
                            var v = grid.getView ? grid.getView() : null;
                            if (v && v.loadMask && typeof v.loadMask.hide === 'function') v.loadMask.hide();
                        }
                    } catch(e) {}
                }
            } catch(e) {
                console.warn('[ERP Optimizer] Erro ao alternar bloqueio da interface:', e);
            }
        }
        window.__ERP_DESBLOQUEAR_INTERFACE = function() {
            bloquearInterfaceDuranteBusca(false);
        };

        // Tecla ESC para desbloqueio manual de emergência caso a rede do ERP trave
        window.addEventListener('keydown', function(ev) {
            if (ev.key === 'Escape' && window.__ERP_BUSCA_EM_ANDAMENTO) {
                console.warn('[ERP Optimizer] Tecla ESC pressionada: desbloqueando interface manualmente.');
                bloquearInterfaceDuranteBusca(false);
                mostrarToastNotificacao('Interface liberada manualmente.', '#2563eb');
            }
        });

        function removerMascaraCarregamento() {
            bloquearInterfaceDuranteBusca(false);
            try {
                var grid = obterGridProducaoAtivo();
                if (grid) {
                    if (grid.loadMask && typeof grid.loadMask.hide === 'function') grid.loadMask.hide();
                    var view = grid.getView ? grid.getView() : null;
                    if (view && view.loadMask && typeof view.loadMask.hide === 'function') view.loadMask.hide();
                }
                removerBadgeProgresso();
                // Limpa resquícios de divs de máscara
                document.querySelectorAll('.x-mask-msg').forEach(function(el) {
                    el.remove();
                });
            } catch(e) {}
        }

        function atualizarBadgeProgresso(processados, totalBanco, totalRegistros, concluido) {
            try {
                // Remove qualquer badge flutuante antigo se houver
                var elAntigo = document.getElementById('erp-badge-progresso');
                if (elAntigo) elAntigo.remove();

                var grid = obterGridProducaoAtivo();
                if (!grid) return;
                var topTb = grid.down ? grid.down('toolbar[dock="top"]') : null;
                if (!topTb) return;

                var comp = obterOuCriarComponenteProgresso(topTb);
                if (!comp) return;

                var isModo = (window.__ERP_CACHE_LIBERACAO && window.__ERP_CACHE_LIBERACAO.isModoLiberacao !== undefined)
                    ? window.__ERP_CACHE_LIBERACAO.isModoLiberacao
                    : ((sessionStorage.getItem('MODO_LIBERACAO_OP') || localStorage.getItem('MODO_LIBERACAO_OP')) === 'true');

                var rotuloItem = isModo ? 'OPs prontas' : 'ordens carregadas';
                var rotuloItemCurto = isModo ? 'prontas' : 'ordens';

                if (concluido) {
                    comp.show();
                    if (comp.update) {
                        comp.update(
                            '<span class="ag-progresso-concluido">' +
                            '<b>' + totalRegistros.toLocaleString('pt-BR') + '</b> ' + rotuloItem + ' (' + totalBanco.toLocaleString('pt-BR') + ' no banco)' +
                            '</span>'
                        );
                    }
                    if (topTb.updateLayout) topTb.updateLayout();
                    setTimeout(function() {
                        try {
                            if (comp && !comp.isDestroyed) {
                                comp.hide();
                                if (topTb.updateLayout) topTb.updateLayout();
                            }
                        } catch(e) {}
                    }, 6000);
                    return;
                }

                var pct = totalBanco > 0 ? Math.round((processados / totalBanco) * 100) : 0;
                comp.show();
                if (comp.update) {
                    comp.update(
                        '<span class="ag-progresso-ativo">' +
                        '<span class="ag-tb-spinner"></span>' +
                        'Carregando banco: <b>' + processados.toLocaleString('pt-BR') + '</b> / ' + totalBanco.toLocaleString('pt-BR') + ' (' + pct + '%) • <b>' + totalRegistros.toLocaleString('pt-BR') + '</b> ' + rotuloItemCurto +
                        '</span>'
                    );
                }
                if (topTb.updateLayout) topTb.updateLayout();
            } catch(e) {}
        }

        function carregarRestanteChunksLiberacao(optionsOriginais, totalBanco, idBusca) {
            if (idBusca !== idBuscaAtual) return;

            var offsets = [];
            for (var offset = CHUNK_SIZE_SEGURO; offset < totalBanco; offset += CHUNK_SIZE_SEGURO) {
                offsets.push(offset);
            }

            if (offsets.length === 0) {
                finalizarCargaChunks(idBusca);
                return;
            }

            var indiceAtual = 0;
            var maxConcorrencia = 6; // Máximo de conexões simultâneas permitidas pelo Chrome por domínio (50% mais vazão)
            var ativos = 0;
            var processadosContador = CHUNK_SIZE_SEGURO;

            function processarProximos() {
                if (idBusca !== idBuscaAtual) {
                    removerMascaraCarregamento();
                    return;
                }

                while (ativos < maxConcorrencia && indiceAtual < offsets.length) {
                    var off = offsets[indiceAtual++];
                    ativos++;
                    executarChunk(off);
                }

                if (ativos === 0 && indiceAtual >= offsets.length) {
                    finalizarCargaChunks(idBusca);
                }
            }

            function executarChunk(off) {
                // Remove parâmetros prévios de paginação da URL para não duplicar start/limit no ASP.NET MVC
                var urlLimpa = (optionsOriginais.url || '')
                    .replace(/([?&])start=\d+/g, '')
                    .replace(/([?&])limit=\d+/g, '')
                    .replace(/([?&])page=\d+/g, '')
                    .replace(/([?&])pageSize=\d+/g, '')
                    .replace(/\?&/, '?')
                    .replace(/[?&]$/, '');

                var paramsChunk = Ext.apply({}, optionsOriginais.params || {});
                paramsChunk.start = off;
                paramsChunk.limit = CHUNK_SIZE_SEGURO;
                paramsChunk.pageSize = CHUNK_SIZE_SEGURO;
                paramsChunk.page = Math.floor(off / CHUNK_SIZE_SEGURO) + 1;

                Ext.Ajax.request({
                    url: urlLimpa,
                    method: optionsOriginais.method || 'GET',
                    params: paramsChunk,
                    timeout: 90000,
                    _ehChunkInterno: true,
                    success: function(resp) {
                        ativos--;
                        if (idBusca === idBuscaAtual) {
                            // Renova o timer de segurança enquanto os chunks estiverem respondendo ativamente
                            if (window.__ERP_FAILSAFE_BUSCA_TIMER) {
                                clearTimeout(window.__ERP_FAILSAFE_BUSCA_TIMER);
                                window.__ERP_FAILSAFE_BUSCA_TIMER = setTimeout(function() {
                                    if (window.__ERP_BUSCA_EM_ANDAMENTO) {
                                        console.warn('[ERP Optimizer] Failsafe: chunks pararam de chegar, liberando interface.');
                                        bloquearInterfaceDuranteBusca(false);
                                    }
                                }, 15000);
                            }
                            try {
                                var pacote = Ext.decode(resp.responseText);
                                if (pacote && Array.isArray(pacote.registros) && pacote.registros.length > 0) {
                                    var bloqueadasChunks = obterOpsBloqueadasMRP();
                                    var isModoAtivoChunk = (window.__ERP_CACHE_LIBERACAO && window.__ERP_CACHE_LIBERACAO.isModoLiberacao !== undefined)
                                        ? window.__ERP_CACHE_LIBERACAO.isModoLiberacao
                                        : ((sessionStorage.getItem('MODO_LIBERACAO_OP') || localStorage.getItem('MODO_LIBERACAO_OP')) === 'true');

                                    if (window.__ERP_CACHE_LIBERACAO) {
                                        if (!Array.isArray(window.__ERP_CACHE_LIBERACAO.todosRegistrosBrutos)) {
                                            window.__ERP_CACHE_LIBERACAO.todosRegistrosBrutos = [];
                                        }
                                        window.__ERP_CACHE_LIBERACAO.todosRegistrosBrutos.push.apply(window.__ERP_CACHE_LIBERACAO.todosRegistrosBrutos, pacote.registros);
                                    }

                                    var itensValidos = pacote.registros.filter(function(item) {
                                        if (isOpBloqueadaMRP(item, bloqueadasChunks)) return false;
                                        // Se Modo Liberação estiver ativo, filtra dependências; se desativado, traz todos os itens
                                        if (isModoAtivoChunk) {
                                            return item && item.PossuiDependencia === false;
                                        }
                                        return true;
                                    });

                                    if (window.__ERP_CACHE_LIBERACAO && Array.isArray(window.__ERP_CACHE_LIBERACAO.registros)) {
                                        window.__ERP_CACHE_LIBERACAO.registros.push.apply(window.__ERP_CACHE_LIBERACAO.registros, itensValidos);
                                    }
                                }
                                processadosContador += CHUNK_SIZE_SEGURO;
                                var totalSemDepAtual = (window.__ERP_CACHE_LIBERACAO && window.__ERP_CACHE_LIBERACAO.registros) ? window.__ERP_CACHE_LIBERACAO.registros.length : 0;
                                atualizarBadgeProgresso(Math.min(processadosContador, totalBanco), totalBanco, totalSemDepAtual, false);

                                // Atualiza a barra de paginação em tempo real conforme os dados chegam
                                var grid = obterGridProducaoAtivo();
                                if (grid) {
                                    var store = grid.getStore ? grid.getStore() : null;
                                    var pt = grid.down ? grid.down('pagingtoolbar') : null;
                                    if (store && pt) {
                                        store.totalCount = totalSemDepAtual;
                                        if (typeof pt.onLoad === 'function') {
                                            pt.onLoad();
                                        }
                                    }
                                }
                            } catch(e) {}
                        }
                        processarProximos();
                    },
                    failure: function() {
                        ativos--;
                        processarProximos();
                    }
                });
            }

            processarProximos();
        }

        function finalizarCargaChunks(idBusca) {
            // Desbloqueia a interface garantidamente antes de qualquer checagem
            bloquearInterfaceDuranteBusca(false);

            if (idBusca !== idBuscaAtual) return;
            if (!window.__ERP_CACHE_LIBERACAO || !Array.isArray(window.__ERP_CACHE_LIBERACAO.registros)) return;

            window.__ERP_CACHE_LIBERACAO.carregando = false;

            // Ordenação global da carga: se o usuário já tiver uma coluna ordenada no grid, respeita ela; senão usa a preferência de data
            var gridTemp = obterGridProducaoAtivo();
            var storeTemp = (gridTemp && gridTemp.getStore) ? gridTemp.getStore() : null;
            var sorterAtivo = (storeTemp && storeTemp.sorters && storeTemp.sorters.first) ? storeTemp.sorters.first() : null;

            if (sorterAtivo && sorterAtivo.property) {
                window.__ERP_CACHE_LIBERACAO.registros.sort(function(a, b) {
                    return compararValoresGridProducao(a, b, sorterAtivo.property, sorterAtivo.direction);
                });
            } else {
                var ordenacaoData = sessionStorage.getItem('ORDENACAO_DATA_OP') || localStorage.getItem('ORDENACAO_DATA_OP') || 'padrao';
                if (ordenacaoData === 'desc' || ordenacaoData === 'asc') {
                    window.__ERP_CACHE_LIBERACAO.registros.sort(function(a, b) {
                        return compararValoresGridProducao(a, b, 'DataDeMovimentacao', ordenacaoData);
                    });
                }
            }

            var totalReal = window.__ERP_CACHE_LIBERACAO.registros.length;
            var grid = obterGridProducaoAtivo();
            if (grid) {
                otimizarColunasGrid(grid);
                var store = grid.getStore ? grid.getStore() : null;
                var pt = grid.down ? grid.down('pagingtoolbar') : null;
                if (store) {
                    var primeiros500 = window.__ERP_CACHE_LIBERACAO.registros.slice(0, 500);
                    if (store.loadData) {
                        store.loadData(primeiros500);
                    }
                    store.totalCount = totalReal;
                }
                if (pt && typeof pt.onLoad === 'function') {
                    pt.onLoad();
                }
            }

            var isModo = window.__ERP_CACHE_LIBERACAO.isModoLiberacao;
            atualizarBadgeProgresso(window.__ERP_CACHE_LIBERACAO.totalBanco, window.__ERP_CACHE_LIBERACAO.totalBanco, totalReal, true);
            if (isModo) {
                mostrarToastNotificacao('<b>' + totalReal.toLocaleString('pt-BR') + '</b> OPs sem dependência carregadas de toda a busca (' + window.__ERP_CACHE_LIBERACAO.totalBanco.toLocaleString('pt-BR') + ' no banco)!');
                console.info('[ERP Optimizer] Carga integral concluída: ' + totalReal + ' OPs sem dependência disponíveis.');
            } else {
                mostrarToastNotificacao('<b>' + totalReal.toLocaleString('pt-BR') + '</b> ordens de produção carregadas com sucesso (' + window.__ERP_CACHE_LIBERACAO.totalBanco.toLocaleString('pt-BR') + ' no banco)!');
                console.info('[ERP Optimizer] Carga integral concluída: ' + totalReal + ' ordens de produção disponíveis.');
            }
        }

        window.Ext.Ajax.on('beforerequest', function(connection, options) {
            if (options._ehChunkInterno) {
                return true;
            }

            if (options.url && options.url.indexOf('GravarMensagemDeErroDeScript') !== -1) {
                return false;
            }

            // Intercepta tentativas de autorização/liberação para capturar as OPs do lote ou individuais
            if (options.url && (options.url.indexOf('AutorizarProducao') !== -1 || options.url.indexOf('AutorizarProducaoAdministrativamente') !== -1)) {
                window.__ERP_EM_OPERACAO_PRODUCAO = Date.now();
                window.__ERP_ULTIMO_ACAO_EXECUTAR = Date.now();
                ultimoMomentoUsuario = Date.now();
                try {
                    sessionStorage.setItem('ULTIMO_CLIQUE_MANUAL', String(Date.now()));
                } catch (e) {}

                options.timeout = 600000; // 10 minutos para autorizações volumosas

                var projecoes = [];
                try {
                    if (options.jsonData && options.jsonData.projecoes) {
                        projecoes = options.jsonData.projecoes;
                    } else if (typeof options.params === 'string') {
                        var parsed = window.Ext.decode(options.params);
                        if (parsed && parsed.projecoes) projecoes = parsed.projecoes;
                    } else if (options.params && options.params.projecoes) {
                        projecoes = options.params.projecoes;
                    }
                } catch (e) {}

                window.__ERP_ULTIMA_TENTATIVA_LIBERACAO = {
                    timestamp: Date.now(),
                    url: options.url,
                    projecoes: Array.isArray(projecoes) ? projecoes : []
                };
            }

            if (options.url && options.url.indexOf('ManutencaoDeDatas/Listar') !== -1) {
                if (options._isBuscaAutomaticaCsv) return;
                var isDocAuxAtivo = (sessionStorage.getItem('PESQUISAR_DOC_AUX_SOMENTE') || localStorage.getItem('PESQUISAR_DOC_AUX_SOMENTE')) === 'true';
                var gridMD = obterGridSelecaoManutencaoDatas();
                if (gridMD) {
                    var chk = gridMD.down ? gridMD.down('#chkPesquisarDocAuxSomente') : null;
                    if (chk) isDocAuxAtivo = !!chk.getValue();
                }

                var tamPagina = 30;
                if (gridMD && gridMD.pageSize) {
                    tamPagina = gridMD.pageSize;
                } else {
                    var valSalvo = parseInt(sessionStorage.getItem('MANUTENCAO_DATAS_PAGE_SIZE') || localStorage.getItem('MANUTENCAO_DATAS_PAGE_SIZE'), 10);
                    if ([30, 50, 100, 150, 200, 500].indexOf(valSalvo) !== -1) tamPagina = valSalvo;
                }

                if (options.params) {
                    options.params.limit = tamPagina;

                    if (isDocAuxAtivo && options.params.valorDeConsulta) {
                        var termo = String(options.params.valorDeConsulta).trim();
                        options._filtroDocAuxOriginal = termo;

                        var matchNumeroFinal = termo.match(/(?:-|\s|^)(\d+)$/);
                        if (matchNumeroFinal && matchNumeroFinal[1] && termo.indexOf('-') !== -1) {
                            options.params.valorDeConsulta = matchNumeroFinal[1];
                        }
                    }
                }
            }

            if (options.url && options.url.indexOf('ListarProducao') !== -1) {
                const bloquearAutoRefresh = (sessionStorage.getItem('BLOQUEAR_AUTO_REFRESH_OP') ?? localStorage.getItem('BLOQUEAR_AUTO_REFRESH_OP')) !== 'false';
                
                const agora = Date.now();
                const ultimoCliqueStorage = parseInt(sessionStorage.getItem('ULTIMO_CLIQUE_MANUAL') || '0', 10);
                const ultimoMomento = Math.max(
                    ultimoMomentoUsuario, 
                    ultimoCliqueStorage,
                    window.__ERP_ULTIMO_ACAO_EXECUTAR || 0,
                    window.__ERP_EM_OPERACAO_PRODUCAO || 0
                );
                // Margem segura de 5 minutos para processamentos demorados do ERP (ex: autorização de 50+ OPs)
                const isAcaoManual = (agora - ultimoMomento < 300000);

                if (primeiraCargaFeita && !isAcaoManual && bloquearAutoRefresh) {
                    console.info('[ERP Optimizer] Auto-refresh em segundo plano prevenido de forma segura.');
                    var respVazia = {
                        responseText: window.Ext.encode({ total: 0, registros: [] }),
                        status: 200,
                        statusText: "OK"
                    };
                    setTimeout(function() {
                        try {
                            if (typeof options.success === 'function') options.success.call(options.scope || window, respVazia, options);
                            if (typeof options.callback === 'function') options.callback.call(options.scope || window, options, true, respVazia);
                        } catch(e) {}
                    }, 10);
                    bloquearInterfaceDuranteBusca(false);
                    return false;
                }

                const isModoLiberacaoAtivo = (sessionStorage.getItem('MODO_LIBERACAO_OP') || localStorage.getItem('MODO_LIBERACAO_OP')) === 'true';

                if (!options.params) {
                    options.params = {};
                }

                options.timeout = 180000;

                var start = parseInt(options.params.start, 10) || 0;
                var page = parseInt(options.params.page, 10) || 1;

                // 1. Paginação instantânea em cache:
                // Funciona para qualquer busca (com ou sem Modo Liberação) quando navegando de página
                if (window.__ERP_CACHE_LIBERACAO && Array.isArray(window.__ERP_CACHE_LIBERACAO.registros) && (start > 0 || page > 1)) {
                    var idadeCache = Date.now() - (window.__ERP_CACHE_LIBERACAO.timestamp || 0);
                    if (idadeCache < 180000) { // Cache válido por 3 minutos
                        var todos = window.__ERP_CACHE_LIBERACAO.registros;
                        var tamanhoPagina = 500;
                        var fatiados = todos.slice(start, start + tamanhoPagina);
                        
                        var respostaSimulada = {
                            total: todos.length,
                            registros: fatiados
                        };
                        
                        var objResposta = {
                            responseText: window.Ext.encode(respostaSimulada),
                            status: 200,
                            statusText: "OK"
                        };
                        
                        setTimeout(function() {
                            try {
                                if (typeof options.success === 'function') {
                                    options.success.call(options.scope || window, objResposta, options);
                                }
                                if (typeof options.callback === 'function') {
                                    options.callback.call(options.scope || window, options, true, objResposta);
                                }
                            } catch(err) {
                                console.error('[ERP Optimizer] Erro na paginação em cache:', err);
                            }
                        }, 10);
                        
                        bloquearInterfaceDuranteBusca(false);
                        return false; // Evita requisição de rede repetida
                    }
                }

                // 2. Consulta ao Servidor:
                var limiteDesejado = CHUNK_SIZE_SEGURO;

                options.params.limit = limiteDesejado;
                options.params.pageSize = limiteDesejado;
                if (options.jsonData && typeof options.jsonData === 'object') {
                    options.jsonData.limit = limiteDesejado;
                }
                if (options.url && options.url.indexOf('limit=') !== -1) {
                    options.url = options.url.replace(/limit=\d+/, 'limit=' + limiteDesejado);
                }

                idBuscaAtual++;
                options._ehPrimeiroChunkLiberacao = true;
                removerBadgeProgresso();

                // Bloqueia a interface durante a busca (com failsafe de 15s)
                bloquearInterfaceDuranteBusca(true, isModoLiberacaoAtivo);

                try {
                    otimizarColunasDeTodosOsGrids();
                    var gridAtivo = obterGridProducaoAtivo();
                    if (gridAtivo) {
                        sincronizarGridPara500(gridAtivo);
                        otimizarColunasGrid(gridAtivo);
                    }
                } catch(e) {}
            }
        });

        window.Ext.Ajax.on('requestcomplete', function(connection, response, options) {
            if (options._ehChunkInterno) {
                return; // Chunk interno já tratado pelo callback
            }

            // Se terminou uma autorização de produção, analisa a resposta, invalida cache e recarrega a grade
            if (options.url && (options.url.indexOf('AutorizarProducao') !== -1 || options.url.indexOf('AutorizarProducaoAdministrativamente') !== -1)) {
                window.__ERP_EM_OPERACAO_PRODUCAO = Date.now();
                window.__ERP_ULTIMO_ACAO_EXECUTAR = Date.now();
                ultimoMomentoUsuario = Date.now();
                try {
                    sessionStorage.setItem('ULTIMO_CLIQUE_MANUAL', String(Date.now()));
                } catch(e) {}

                // Invalida o cache de OPs para garantir que a grade busque dados frescos
                window.__ERP_CACHE_LIBERACAO = null;

                // Analisa a resposta do servidor para feedback claro
                try {
                    var respTexto = (response && response.responseText) ? response.responseText : '';
                    var objResp = null;
                    try { objResp = window.Ext.decode(respTexto); } catch(e) {}

                    if (objResp) {
                        if (objResp.success === false || objResp.sucesso === false || (Array.isArray(objResp.errors) && objResp.errors.length > 0)) {
                            var msgErro = objResp.mensagem || objResp.message || (objResp.errors ? objResp.errors.join('; ') : 'Não foi possível autorizar as operações.');
                            console.warn('[ERP Optimizer] Resposta de falha na autorização:', msgErro);
                            mostrarToastNotificacao('<b>Atenção:</b> ' + msgErro, '#dc2626');
                        } else if (objResp.success === true || objResp.sucesso === true) {
                            mostrarToastNotificacao('Operação(ões) autorizada(s) com sucesso!', '#16a34a');
                        }
                    }
                } catch(e) {}

                // Fecha a barra de espera suavemente se ainda estiver visível após 500ms
                setTimeout(function() {
                    fecharPopupAutorizacaoProducao();
                }, 500);

                // Recarrega a grade após a autorização para exibir o status atualizado
                setTimeout(function() {
                    recarregarGridAposOperacaoProducao();
                }, 700);
            }

            // Verifica se a resposta foi de AutorizarProducao e se retornou algum erro de MRP em 200
            tratarPossivelErroMRP(response, options);
            if (options && options.url && (options.url.indexOf('ManutencaoDeDatas') !== -1 || options.url.indexOf('ListarAlteracoes') !== -1)) {
                if (window.Ext && window.Ext.Msg && window.Ext.Msg.isVisible && window.Ext.Msg.isVisible()) {
                    window.Ext.Msg.hide();
                }
                var gridLog = window.Ext.ComponentQuery ? window.Ext.ComponentQuery.query('[itemid=listaDeLogDeManutencaoDeDatas]')[0] : null;
                if (gridLog) {
                    if (gridLog.loadMask && gridLog.loadMask.hide) gridLog.loadMask.hide();
                    var vl = gridLog.getView ? gridLog.getView() : null;
                    if (vl && vl.loadMask && vl.loadMask.hide) vl.loadMask.hide();
                }
            }

            if (options.url && options.url.indexOf('ListarProducao') !== -1) {
                primeiraCargaFeita = true;
                otimizarColunasDeTodosOsGrids();

                setTimeout(function() {
                    fecharPopupAutorizacaoProducao();
                    limparBotoesOrfaosDoTopo();
                    limparMascarasOrfas();
                    otimizarColunasDeTodosOsGrids();
                    var gridAtivo = obterGridProducaoAtivo();
                    if (gridAtivo) {
                        atualizarElementosDoGrid(gridAtivo);
                    }
                }, 100);

                const isModoLiberacaoAtivo = (sessionStorage.getItem('MODO_LIBERACAO_OP') || localStorage.getItem('MODO_LIBERACAO_OP')) === 'true';
                const ordenacaoData = sessionStorage.getItem('ORDENACAO_DATA_OP') || localStorage.getItem('ORDENACAO_DATA_OP') || 'padrao';
                var bloqueadas = obterOpsBloqueadasMRP();
                var temBloqueadas = Object.keys(bloqueadas).length > 0;
                
                try {
                    let dados = window.Ext.decode(response.responseText);
                    
                    if (dados && Array.isArray(dados.registros)) {
                        let totalOriginalBruto = dados.total || dados.registros.length;
                        let registrosProcessados = dados.registros;

                        // Filtra todas as operações bloqueadas por MRP salvas no localStorage
                        if (temBloqueadas) {
                            registrosProcessados = registrosProcessados.filter(item => !isOpBloqueadaMRP(item, bloqueadas));
                        }

                        // Se Modo Liberação estiver ATIVO, filtra apenas as que não possuem dependências anteriores
                        // Se Modo Liberação estiver DESATIVADO, MANTÉM TODAS as ordens (não analisa dependência)
                        if (isModoLiberacaoAtivo) {
                            registrosProcessados = registrosProcessados.filter(item => item && item.PossuiDependencia === false);
                        }

                        // Ordenação por data
                        if (ordenacaoData === 'desc' || ordenacaoData === 'asc') {
                            registrosProcessados.sort(function(a, b) {
                                return compararValoresGridProducao(a, b, 'DataDeMovimentacao', ordenacaoData);
                            });
                        }

                        // Armazena em cache as OPs carregadas deste primeiro lote (incluindo todosRegistrosBrutos)
                        window.__ERP_CACHE_LIBERACAO = {
                            timestamp: Date.now(),
                            registros: registrosProcessados.slice(),
                            todosRegistrosBrutos: dados.registros.slice(),
                            totalBanco: totalOriginalBruto,
                            carregando: totalOriginalBruto > CHUNK_SIZE_SEGURO,
                            isModoLiberacao: isModoLiberacaoAtivo
                        };

                        var tamanhoPagina = 500;
                        dados.total = registrosProcessados.length;
                        dados.registros = registrosProcessados.slice(0, tamanhoPagina);

                        response.responseText = window.Ext.encode(dados);

                        // Se o banco de dados tem mais registros do que o primeiro chunk seguro, busca o restante em paralelo
                        if (totalOriginalBruto > CHUNK_SIZE_SEGURO) {
                            atualizarBadgeProgresso(CHUNK_SIZE_SEGURO, totalOriginalBruto, registrosProcessados.length, false);
                            var meuIdBusca = idBuscaAtual;
                            setTimeout(function() {
                                carregarRestanteChunksLiberacao(options, totalOriginalBruto, meuIdBusca);
                            }, 40);
                        } else {
                            // Busca concluída com pacote único
                            bloquearInterfaceDuranteBusca(false);
                            if (isModoLiberacaoAtivo) {
                                mostrarToastNotificacao('<b>' + registrosProcessados.length.toLocaleString('pt-BR') + '</b> OPs sem dependência encontradas!');
                            } else {
                                mostrarToastNotificacao('<b>' + registrosProcessados.length.toLocaleString('pt-BR') + '</b> ordens de produção carregadas!');
                            }
                        }

                        if (registrosProcessados.length === 0) {
                            setTimeout(function() {
                                if (typeof desmarcarCabecalhoSelecaoGrid === 'function') {
                                    desmarcarCabecalhoSelecaoGrid();
                                }
                            }, 50);
                        }
                    } else {
                        // Resposta sem registros ou não esperada: garante desbloqueio
                        bloquearInterfaceDuranteBusca(false);
                    }
                } catch (e) {
                    console.error("[ERP Optimizer] Erro ao tentar processar pacote do servidor.", e);
                    bloquearInterfaceDuranteBusca(false);
                }
            }

            if (options.url && options.url.indexOf('ManutencaoDeDatas/Listar') !== -1) {
                if (options._isBuscaAutomaticaCsv) return;
                try {
                    var isDocAuxAtivo = (sessionStorage.getItem('PESQUISAR_DOC_AUX_SOMENTE') || localStorage.getItem('PESQUISAR_DOC_AUX_SOMENTE')) === 'true';
                    var gridMD = obterGridSelecaoManutencaoDatas();
                    if (gridMD) {
                        var chk = gridMD.down ? gridMD.down('#chkPesquisarDocAuxSomente') : null;
                        if (chk) isDocAuxAtivo = !!chk.getValue();
                        configurarGridSelecaoManutencaoDatas(gridMD);
                    }

                    var termoBusca = options._filtroDocAuxOriginal || (options.params && options.params.valorDeConsulta) || '';
                    if (!termoBusca && gridMD) {
                        var sf = gridMD.textField || (gridMD.down ? gridMD.down('[name=searchField]') : null);
                        if (sf && sf.getValue) termoBusca = sf.getValue();
                    }

                    var sortProp = null;
                    var sortDir = 'ASC';
                    try {
                        var sortParam = options.params && options.params.sort;
                        if (typeof sortParam === 'string' && sortParam.trim() !== '') {
                            sortParam = window.Ext.decode(sortParam);
                        }
                        if (Array.isArray(sortParam) && sortParam.length > 0 && sortParam[0]) {
                            sortProp = sortParam[0].property;
                            sortDir = sortParam[0].direction || 'ASC';
                        } else if (sortParam && typeof sortParam === 'object' && sortParam.property) {
                            sortProp = sortParam.property;
                            sortDir = sortParam.direction || 'ASC';
                        }
                    } catch (e) {}

                    if (!sortProp && gridMD) {
                        var stMD = gridMD.getStore ? gridMD.getStore() : null;
                        var firstSorter = (stMD && stMD.sorters && typeof stMD.sorters.first === 'function') ? stMD.sorters.first() : null;
                        if (firstSorter && firstSorter.property) {
                            sortProp = firstSorter.property;
                            sortDir = firstSorter.direction || 'ASC';
                        } else {
                            var colCod = obterColunaManutencaoPorDataIndex(gridMD, 'IDDoProduto');
                            if (colCod && (colCod.sortState === 'ASC' || colCod.sortState === 'DESC')) {
                                sortProp = 'IDDoProduto';
                                sortDir = colCod.sortState;
                            }
                        }
                    }

                    var precisaFiltrarDocAux = !!(isDocAuxAtivo && termoBusca && termoBusca.trim() !== '');
                    var precisaOrdenarPorCodigo = (sortProp === 'IDDoProduto' || sortProp === 'IdRefDoProduto');

                    if (precisaFiltrarDocAux || precisaOrdenarPorCodigo) {
                        var jsonRes = window.Ext.decode(response.responseText);
                        var modificouJson = false;

                        if (precisaFiltrarDocAux && jsonRes && Array.isArray(jsonRes.registros)) {
                            var t = termoBusca.trim().toUpperCase();
                            var totalOriginal = jsonRes.total || jsonRes.registros.length;
                            var filtrados = jsonRes.registros.filter(function(reg) {
                                return registroCorrespondeDocOuAux(reg, t);
                            });

                            if (filtrados.length !== jsonRes.registros.length) {
                                var diff = jsonRes.registros.length - filtrados.length;
                                jsonRes.registros = filtrados;
                                jsonRes.total = Math.max(filtrados.length, totalOriginal - diff);
                                modificouJson = true;
                            }
                        }

                        if (precisaOrdenarPorCodigo && jsonRes && Array.isArray(jsonRes.registros) && jsonRes.registros.length > 1) {
                            jsonRes.registros.sort(function(a, b) {
                                return compararProdutoManutencaoDatas(a, b, 'codigo', sortDir);
                            });
                            modificouJson = true;
                        }

                        if (modificouJson) {
                            response.responseText = window.Ext.encode(jsonRes);
                        }
                    }
                } catch(e) {
                    console.error("[ERP Optimizer] Erro ao processar Manutenção de Datas/Listar:", e);
                }
            }
        });

        window.Ext.Ajax.on('requestexception', function(connection, response, options) {
            bloquearInterfaceDuranteBusca(false);
            if (options && options._isBuscaAutomaticaCsv) return;
            if (options.url && (options.url.indexOf('AutorizarProducao') !== -1 || options.url.indexOf('AutorizarProducaoAdministrativamente') !== -1)) {
                setTimeout(function() {
                    fecharPopupAutorizacaoProducao();
                }, 500);
            }
            tratarPossivelErroMRP(response, options);
        });

        // Função global chamada pelo Popup da extensão ou atalhos
        window.__ERP_FINALIZAR_EM_LOTE = function() {
            dispararFluxoFinalizacaoLote();
        };

        // Ponte de retrocompatibilidade de variáveis globais e aliases legados
        try {
            ['__ERP_CACHE_LIBERACAO', '__ERP_FINALIZAR_EM_LOTE', '__ERP_ULTIMA_TENTATIVA_LIBERACAO', '__ERP_EM_OPERACAO_PRODUCAO', '__ERP_ULTIMO_ACAO_EXECUTAR'].forEach(function(prop) {
                var alias = prop.replace('__ERP_', '__AG2WEB_');
                Object.defineProperty(window, alias, {
                    get: function() { return window[prop]; },
                    set: function(v) { window[prop] = v; },
                    configurable: true
                });
            });
        } catch(e) {}

        // Ouvinte de sincronização imediata com o Popup da extensão
        var sincronizarComPopup = function() {
            try {
                var grid = obterGridProducaoAtivo();
                if (grid) {
                    var chk = grid.down ? grid.down('#chkModoLiberacaoTop') : null;
                    if (chk) {
                        var isModoAtivo = (sessionStorage.getItem('MODO_LIBERACAO_OP') || localStorage.getItem('MODO_LIBERACAO_OP')) === 'true';
                        if (chk.getValue() !== isModoAtivo) {
                            chk.suspendEvents(false);
                            chk.setValue(isModoAtivo);
                            chk.resumeEvents();
                        }
                    }
                }
            } catch(e) {}
        };
        window.addEventListener('erp_modo_liberacao_alterado', sincronizarComPopup);
        window.addEventListener('ag2web_modo_liberacao_alterado', sincronizarComPopup);

        console.info("[ERP Optimizer] Extensão carregada com sucesso! Limite 500, Detecção Multi-Camadas e Finalização com Confirmação ativas.");
    }
}, 50);