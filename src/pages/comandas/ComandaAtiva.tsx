import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Layout } from '../../components/Layout';
import { comandaService } from '../../services/comandaService';
import { acompanhamentoService } from '../../services/acompanhamentoService';
import { produtoService } from '../../services/produtoService';
import { Comanda, Product, ComandaItem, PaymentMethod } from '../../types/database.types';
import { formatCurrency } from '../../utils/formatCurrency';
import { Button } from '../../components/ui/Button';
import { 
  Plus, 
  Minus, 
  Trash2, 
  ChevronLeft, 
  CreditCard, 
  Search,
  ShoppingCart,
  Printer
  , X
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { playNotificationSound } from '../../utils/playNotificationSound';

type PaymentEntry = { forma_pagamento: PaymentMethod; valor: string };
type PaymentTarget = 'total' | 'service' | 'custom';

const parseAmount = (value: string) => {
  const amount = Number(value.replace(',', '.'));
  return Number.isFinite(amount) ? amount : 0;
};

export default function ComandaAtiva() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [comanda, setComanda] = useState<any>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [draftQuantities, setDraftQuantities] = useState<Record<string, number>>({});
  const [isConfirmingDraft, setIsConfirmingDraft] = useState(false);
  const [isSubmittingClose, setIsSubmittingClose] = useState(false);
  const [removingProductKeys, setRemovingProductKeys] = useState<string[]>([]);
  const [showOptionsModal, setShowOptionsModal] = useState(false);
  const [optionsProduct, setOptionsProduct] = useState<Product | null>(null);
  const [availableAcompanhamentos, setAvailableAcompanhamentos] = useState<string[]>([]);
  const [selectedAcompanhamentos, setSelectedAcompanhamentos] = useState<string[]>([]);
  const [precisaPratoOption, setPrecisaPratoOption] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isApplyingDiscount, setIsApplyingDiscount] = useState(false);
  const [discountValue, setDiscountValue] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [paymentEntries, setPaymentEntries] = useState<PaymentEntry[]>([]);
  const [paymentTarget, setPaymentTarget] = useState<PaymentTarget>('total');
  const [customPaymentTarget, setCustomPaymentTarget] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchData = async () => {
    if (!id) return;
    try {
      const [comandaData, productsData] = await Promise.all([
        comandaService.getComandaById(id),
        produtoService.getProducts()
      ]);
      setComanda(comandaData);
      setProducts(productsData);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [id]);

  const handlePrint = () => {
    const printContent = document.getElementById('print-area');
    if (!printContent) return;
    
    const win = window.open('', '', 'width=800,height=600');
    if (!win) return;
    
    win.document.write(`
      <html>
        <head>
          <title>Imprimir Comanda</title>
          <style>
            body { 
              font-family: 'Courier New', Courier, monospace; 
              width: 48mm;
              max-width: 48mm;
              margin: 0; 
              padding: 2mm;
              font-size: 8.5pt;
              line-height: 1.2;
              box-sizing: border-box;
            }
            .text-center { text-align: center; }
            .flex { display: flex; justify-content: space-between; gap: 4px; }
            .border-b { border-bottom: 1px dashed black; }
            .border-t { border-top: 1px dashed black; }
            .pb-2 { padding-bottom: 4px; }
            .mb-2 { margin-bottom: 4px; }
            .mt-4 { margin-top: 8px; }
            .font-bold { font-weight: bold; }
            p, div { margin: 0 0 2px 0; }
          </style>
        </head>
        <body>
          ${printContent.innerHTML}
          <script>
            window.onload = () => {
              window.print();
              window.close();
            };
          </script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const handleCancelComanda = async () => {
    if (!id) return;
    if (profile?.role !== 'admin') {
      setErrorMessage('Apenas administradores podem cancelar comandas.');
      return;
    }
    try {
      await comandaService.cancelComanda(id);
      navigate('/comandas');
    } catch (error) {
      setErrorMessage('Erro ao cancelar comanda');
    }
  };

  const handleDeleteComanda = async () => {
    if (!id) return;
    if (profile?.role !== 'admin') {
      setErrorMessage('Apenas administradores podem excluir comandas.');
      return;
    }
    try {
      await comandaService.deleteComanda(id);
      navigate('/comandas');
    } catch (error) {
      setErrorMessage('Erro ao excluir comanda');
    }
  };

  const addDraftItem = (product: Product) => {
    setDraftQuantities(current => ({
      ...current,
      [product.id]: (current[product.id] || 0) + 1
    }));
  };

  const removeDraftItem = (productId: string) => {
    setDraftQuantities(current => {
      const nextQuantity = Math.max(0, (current[productId] || 0) - 1);
      const next = { ...current };
      if (nextQuantity === 0) delete next[productId];
      else next[productId] = nextQuantity;
      return next;
    });
  };

  const handleAddItem = async (product: Product) => {
    try {
      const categoriaId = product.categoria?.id;
      if (!categoriaId) {
        addDraftItem(product);
        return;
      }

      const acompanhamentos = await acompanhamentoService.getByCategoriaAtivos(categoriaId);
      if (!acompanhamentos || acompanhamentos.length === 0) {
        addDraftItem(product);
        return;
      }

      setOptionsProduct(product);
      setAvailableAcompanhamentos(acompanhamentos);
      setSelectedAcompanhamentos(acompanhamentos);
      setPrecisaPratoOption(true);
      setShowOptionsModal(true);
    } catch (error: any) {
      setErrorMessage(error.message || 'Erro ao preparar item');
    }
  };

  const handleConfirmOptions = () => {
    if (!optionsProduct) return;
    setDraftQuantities(current => ({
      ...current,
      [optionsProduct.id]: (current[optionsProduct.id] || 0) + 1
    }));
    setShowOptionsModal(false);
    setOptionsProduct(null);
  };

  const handleConfirmDraft = async () => {
    if (!id || isConfirmingDraft) return;
    const entries = Object.entries(draftQuantities).filter(([, quantity]) => quantity > 0);
    if (entries.length === 0) return;

    setIsConfirmingDraft(true);
    setErrorMessage(null);
    try {
      await comandaService.addItems(
        id,
        entries.map(([productId, quantity]) => {
          const product = products.find(item => item.id === productId);
          return {
            produtoId: productId,
            quantidade: quantity,
            precoUnitario: product?.preco || 0
          };
        })
      );
      setDraftQuantities({});
      setIsAddingItem(false);
      setSearchTerm('');
      await fetchData();
    } catch (error: any) {
      setErrorMessage(error.message || 'Erro ao adicionar produtos');
    } finally {
      setIsConfirmingDraft(false);
    }
  };

  const handleUpdateQuantity = async (item: ComandaItem, delta: number) => {
    if (!id) return;
    const novaQtd = item.quantidade + delta;
    if (novaQtd <= 0) {
      try {
        await comandaService.removeItem(item.id, id);
      } catch (error: any) {
        setErrorMessage('Erro ao remover item');
      }
    } else {
      try {
        await comandaService.updateItemQuantity(item.id, id, novaQtd, item.preco_unitario);
      } catch (error: any) {
        setErrorMessage(error.message || 'Erro ao atualizar quantidade');
      }
    }
    fetchData();
  };

  const handleRemoveOneFromProduct = async (productKey: string) => {
    if (!id || removingProductKeys.includes(productKey)) return;
    const row = comanda.comanda_itens.find((item: any) => (item.produto?.id || item.produto_id) === productKey && item.quantidade > 0);
    if (!row) return;

    const novaQtd = row.quantidade - 1;
    setRemovingProductKeys(current => [...current, productKey]);
    setComanda((current: any) => ({
      ...current,
      comanda_itens: novaQtd <= 0
        ? current.comanda_itens.filter((item: any) => item.id !== row.id)
        : current.comanda_itens.map((item: any) => item.id === row.id
          ? { ...item, quantidade: novaQtd, subtotal: novaQtd * Number(row.preco_unitario) }
          : item)
    }));

    try {
      if (novaQtd <= 0) {
        await comandaService.removeItem(row.id, id);
      } else {
        await comandaService.updateItemQuantity(row.id, id, novaQtd, row.preco_unitario);
      }
    } catch (error: any) {
      setErrorMessage(error.message || 'Erro ao atualizar quantidade');
      await fetchData();
    } finally {
      setRemovingProductKeys(current => current.filter(key => key !== productKey));
    }
  };

  const billTotal = Number(comanda?.total) || 0;
  const totalWith10Percent = Math.round(billTotal * 1.1 * 100) / 100;
  const amountPaid = paymentEntries.reduce((sum, entry) => sum + parseAmount(entry.valor), 0);
  const chargeAmount = paymentTarget === 'service'
    ? totalWith10Percent
    : paymentTarget === 'custom'
      ? parseAmount(customPaymentTarget)
      : billTotal;
  const requiredPayment = Math.max(billTotal, chargeAmount);
  const remainingAmount = Math.max(0, requiredPayment - amountPaid);
  const hasCardPayment = paymentEntries.some(entry => entry.forma_pagamento === 'Cartão' && parseAmount(entry.valor) > 0);
  const serviceFeeAmount = Math.round(Math.max(0, amountPaid - billTotal) * (hasCardPayment ? 0.95 : 1) * 100) / 100;
  const canConfirmPayment = paymentEntries.length > 0
    && paymentEntries.every(entry => parseAmount(entry.valor) > 0)
    && amountPaid >= requiredPayment
    && (paymentTarget !== 'custom' || chargeAmount >= billTotal);

  const startClosing = () => {
    setPaymentEntries([{ forma_pagamento: 'Dinheiro', valor: billTotal.toFixed(2) }]);
    setPaymentTarget('total');
    setCustomPaymentTarget(billTotal.toFixed(2));
    setErrorMessage(null);
    setIsClosing(true);
  };

  const updatePaymentTarget = (target: PaymentTarget) => {
    setPaymentTarget(target);
    const targetValue = target === 'service'
      ? totalWith10Percent
      : target === 'custom'
        ? parseAmount(customPaymentTarget)
        : billTotal;
    setPaymentEntries(current => current.map((entry, index) => index === 0
      ? {
          ...entry,
          valor: Math.max(0, targetValue - current.slice(1).reduce((sum, payment) => sum + parseAmount(payment.valor), 0)).toFixed(2)
        }
      : entry));
  };

  const updateCustomPaymentTarget = (value: string) => {
    setCustomPaymentTarget(value);
    const targetValue = parseAmount(value);
    setPaymentEntries(current => current.map((entry, index) => index === 0
      ? {
          ...entry,
          valor: Math.max(0, targetValue - current.slice(1).reduce((sum, payment) => sum + parseAmount(payment.valor), 0)).toFixed(2)
        }
      : entry));
  };

  const handleConfirmPayment = async () => {
    if (isSubmittingClose) return;
    if (!id || !user) {
      setErrorMessage('Usuário não identificado.');
      return;
    }
    if (comanda.status === 'pendente_aprovacao') {
      setErrorMessage('Esta comanda já aguarda aprovação do administrador.');
      return;
    }
    if (paymentTarget === 'custom' && chargeAmount < billTotal) {
      setErrorMessage('O valor escolhido não pode ser menor que o total da conta.');
      return;
    }
    if (amountPaid < billTotal) {
      setErrorMessage('A soma dos pagamentos não pode ser menor que o total da conta.');
      return;
    }
    if (!canConfirmPayment) {
      setErrorMessage(`Ainda faltam ${formatCurrency(remainingAmount)} para completar o pagamento.`);
      return;
    }

    const paymentSummary = paymentEntries
      .map(entry => `${entry.forma_pagamento}: ${formatCurrency(parseAmount(entry.valor))}`)
      .join('\n');
    const confirmMessage = `Confirma o fechamento da comanda?\nTotal da conta: ${formatCurrency(billTotal)}\n${paymentSummary}\nTaxa de serviço: ${formatCurrency(serviceFeeAmount)}`;
    if (!window.confirm(confirmMessage)) return;

    setIsSubmittingClose(true);
    setErrorMessage(null);
    try {
      const pagamentos = paymentEntries.map(entry => ({
        valor: parseAmount(entry.valor),
        forma_pagamento: entry.forma_pagamento
      }));

      if (profile?.role === 'admin') {
        await comandaService.closeComanda(id, pagamentos);
      } else {
        playNotificationSound();
        await comandaService.requestCloseComanda(id, pagamentos, user.id);
        setComanda((current: any) => ({ ...current, status: 'pendente_aprovacao' }));
      }
      setIsClosing(false);
      setPaymentEntries([]);
      navigate('/comandas');
    } catch (error: any) {
      setErrorMessage(error.message || 'Erro ao fechar comanda. Verifique se a tabela de pagamentos existe.');
    } finally {
      setIsSubmittingClose(false);
    }
  };

  const handleApplyDiscount = async () => {
    if (!id) return;
    if (profile?.role !== 'admin') {
      setErrorMessage('Apenas administradores podem aplicar descontos.');
      return;
    }
    try {
      const discount = parseAmount(discountValue);
      const itemsSubtotal = (comanda?.comanda_itens || []).reduce((sum: number, item: any) => sum + Number(item.subtotal || 0), 0);
      if (discount < 0 || discount > itemsSubtotal) {
        setErrorMessage(`O desconto deve estar entre R$ 0,00 e ${formatCurrency(itemsSubtotal)}.`);
        return;
      }
      await comandaService.updateDiscount(id, discount);
      setIsApplyingDiscount(false);
      fetchData();
    } catch (error) {
      setErrorMessage('Erro ao aplicar desconto');
    }
  };

  if (loading) return <Layout><div className="animate-pulse space-y-4"><div className="h-12 bg-zinc-200 rounded-xl w-1/4"></div><div className="h-64 bg-zinc-200 rounded-3xl"></div></div></Layout>;

  const comandaTipo = comanda?.tipo || comanda?.tipo_comanda || 'local';
  const comandaTipoLabel = comandaTipo === 'retirada' ? 'Retirada' : 'Local';
  const comandaGarcom = comanda?.usuario?.nome || profile?.nome || 'N/A';

  const filteredProducts = products.filter(p => 
    p.nome.toLowerCase().includes(searchTerm.toLowerCase()) && p.ativo
  );

  // Agrupar produtos por categoria para exibição organizada
  const groupedProducts = filteredProducts.reduce((acc, product) => {
    const categoryName = product.categoria?.nome || 'Geral';
    if (!acc[categoryName]) acc[categoryName] = [];
    acc[categoryName].push(product);
    return acc;
  }, {} as Record<string, Product[]>);

  const groupedComandaItems = comanda.comanda_itens.reduce((acc: any[], item: any) => {
    const productKey = item.produto?.id || item.produto_id;
    const existing = acc.find(group => group.key === productKey);
    if (existing) {
      existing.quantidade += item.quantidade;
      existing.subtotal += Number(item.subtotal);
      existing.rows.push(item);
    } else {
      acc.push({
        ...item,
        key: productKey,
        quantidade: item.quantidade,
        subtotal: Number(item.subtotal),
        rows: [item]
      });
    }
    return acc;
  }, [] as any[]);

  const totalItemCount = comanda.comanda_itens.reduce((total: number, item: any) => total + item.quantidade, 0);

  return (
    <Layout>
      <style dangerouslySetInnerHTML={{ __html: `
        @page {
          size: 48mm auto;
          margin: 0;
        }

        @media print {
          html, body {
            width: 48mm;
            margin: 0;
            padding: 0;
            background: white;
          }

          body * { visibility: hidden; }
          #print-area, #print-area * { visibility: visible; }
          #print-area {
            position: fixed;
            left: 0;
            top: 0;
            width: 48mm;
            max-width: 48mm;
            padding: 2mm;
            margin: 0;
            font-family: 'Courier New', Courier, monospace;
            font-size: 8.5pt;
            line-height: 1.2;
            color: black;
            background: white;
            box-sizing: border-box;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .no-print { display: none !important; }
        }
      `}} />

      <div className="max-w-5xl mx-auto space-y-4 pb-32 md:pb-8 md:space-y-6">
        <div className="flex items-center justify-between gap-4 no-print sticky top-0 z-10 bg-zinc-50 p-4 -mx-4 md:bg-transparent md:p-0 md:mx-0 md:relative">
          <div className="flex items-center gap-3 md:gap-4">
            <Button variant="ghost" size="icon" onClick={() => navigate('/comandas')}>
              <ChevronLeft size={24} />
            </Button>
            <div>
              <h1 className="text-xl md:text-2xl font-black text-zinc-900">Comanda #{comanda.numero_comanda}</h1>
              <p className="text-xs md:text-sm text-zinc-500 font-medium">Status: {comanda.status}</p>
              <p className="text-xs md:text-sm text-zinc-500 font-medium">Tipo: {comandaTipoLabel}</p>
            </div>
          </div>
          <div className="flex gap-2 no-print">
            <Button variant="outline" size="icon" onClick={handlePrint}>
              <Printer size={20} />
            </Button>
            {profile?.role === 'admin' && (
              <Button variant="ghost" size="icon" className="text-red-500 hover:bg-red-50" onClick={() => setShowDeleteConfirm(true)}>
                <Trash2 size={20} />
              </Button>
            )}
          </div>
        </div>

        {errorMessage && (
          <div className="bg-red-50 border border-red-200 text-red-600 p-4 rounded-2xl flex justify-between items-center">
            <span className="font-medium">{errorMessage}</span>
            <button onClick={() => setErrorMessage(null)} className="text-red-400 hover:text-red-600">
              <Plus size={18} className="rotate-45" />
            </button>
          </div>
        )}

        {/* Modal de Opções (Precisa de prato + acompanhamentos dinâmicos) */}
        {showOptionsModal && optionsProduct && (
          <div className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-sm no-print">
            <div className="bg-white rounded-[24px] p-6 w-full max-w-md">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-xl font-black">Opções — {optionsProduct.nome}</h3>
                <button onClick={() => setShowOptionsModal(false)} className="text-zinc-400 hover:text-zinc-600"><X size={20} /></button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-sm font-bold text-zinc-500">Precisa de prato?</label>
                  <div className="mt-2 flex gap-2">
                    <button
                      onClick={() => setPrecisaPratoOption(true)}
                      className={`flex-1 p-3 rounded-2xl font-bold ${precisaPratoOption ? 'bg-emerald-50 border border-emerald-500 text-emerald-600' : 'bg-zinc-50 border border-zinc-200'}`}>
                      Sim
                    </button>
                    <button
                      onClick={() => {
                        setPrecisaPratoOption(false);
                        setSelectedAcompanhamentos([]);
                      }}
                      className={`flex-1 p-3 rounded-2xl font-bold ${!precisaPratoOption ? 'bg-rose-50 border border-zinc-200 text-zinc-600' : 'bg-zinc-50 border border-zinc-200'}`}>
                      Não
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-sm font-bold text-zinc-500">Acompanhamentos</label>
                  <div className="mt-2 grid gap-2">
                    {availableAcompanhamentos.map(name => (
                      <label key={name} className="flex items-center gap-3 p-2 border rounded-lg">
                        <input
                          type="checkbox"
                          checked={selectedAcompanhamentos.includes(name)}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedAcompanhamentos(prev => [...prev, name]);
                            else setSelectedAcompanhamentos(prev => prev.filter(x => x !== name));
                          }}
                        />
                        <span className="font-medium">{name}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button onClick={handleConfirmOptions} className="flex-1">Adicionar</Button>
                  <Button variant="ghost" onClick={() => setShowOptionsModal(false)}>Cancelar</Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Área de Impressão Oculta no Web, Visível no Print */}
        <div id="print-area" className="hidden">
          <div className="text-center border-b border-dashed border-black pb-2 mb-2">
            <h2 className="font-bold">CANTO DO PICUÍ</h2>
            <p>Comanda Nº {comanda.numero_comanda}</p>
            <p>Garçom: {comanda.usuario?.nome || profile?.nome}</p>
          </div>
          <div className="mb-2 text-xs">
            <div>Tipo: {comandaTipoLabel}</div>
            <div>Data: {new Date(comanda.data_abertura).toLocaleDateString('pt-BR')}</div>
          </div>
          <div className="mb-2">
            <p className="font-bold">ITENS:</p>
            {groupedComandaItems.map((item: any) => (
              <div key={item.key} className="flex justify-between text-sm">
                <span>{item.quantidade}x {item.produto?.nome || item.produto_id}</span>
                <span>{formatCurrency(item.subtotal)}</span>
              </div>
            ))}
          </div>
          
          {/* CÁLCULOS PARA TAXA DE SERVIÇO */}
          {(() => {
            const subtotal = comanda.comanda_itens.reduce((acc: number, i: any) => acc + Number(i.subtotal), 0);
            const desconto = comanda.desconto || 0;
            const totalAntesTaxa = subtotal - desconto;
            const taxaServico = totalAntesTaxa * 0.10;
            const totalComTaxa = totalAntesTaxa + taxaServico;

            return (
              <>
                {desconto > 0 && (
                  <div className="flex justify-between text-sm mb-2">
                    <span>DESCONTO:</span>
                    <span>-{formatCurrency(desconto)}</span>
                  </div>
                )}
              
                <div className="border-t border-dashed border-black pt-2 font-bold flex justify-between">
                  <span>TOTAL:</span>
                  <span>{formatCurrency(totalAntesTaxa)}</span>
                </div> 
                 <div className="flex justify-between text-sm mb-2 border-t border-dashed border-black pt-2">
                  <span>TAXA SERVIÇO (10%):</span>
                  <span>{formatCurrency(taxaServico)}</span>
                </div>
                <div className="border-t border-dashed border-black pt-2 font-bold flex justify-between">
                  <span>TOTAL COM TAXA:</span>
                  <span>{formatCurrency(totalComTaxa)}</span>
                </div>
              </>
            );
          })()}
          
          <div className="text-center mt-4 text-[10pt]">
            <p>Data: {new Date(comanda.data_abertura).toLocaleDateString()}</p>
            <p>Obrigado pela preferência!</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6 no-print">
          {/* Itens da Comanda */}
          <div className="md:col-span-2 space-y-4">
            <div className="bg-white rounded-[32px] border border-zinc-100 shadow-sm overflow-hidden">
              <div className="p-4 md:p-6 border-b border-zinc-50 flex items-center justify-between">
                <h3 className="text-base md:text-lg font-bold text-zinc-900 flex items-center gap-2">
                  <ShoppingCart size={18} className="text-orange-500" />
                  Itens
                </h3>
                <span className="text-xs font-bold text-zinc-400 uppercase tracking-widest">
                  {totalItemCount}
                </span>
              </div>
              
              <div className="divide-y divide-zinc-50 max-h-[40vh] md:max-h-none overflow-y-auto">
                {totalItemCount === 0 ? (
                  <div className="p-8 text-center">
                    <p className="text-zinc-400 font-medium mb-4">Nenhum item adicionado.</p>
                    <Button variant="outline" size="sm" onClick={() => setIsAddingItem(true)}>
                      Adicionar Item
                    </Button>
                  </div>
                ) : (
                  groupedComandaItems.map((item: any) => (
                    <div key={item.key} className="p-4 flex items-center justify-between hover:bg-zinc-50 transition-colors gap-2">
                      <div className="flex-1 min-w-0">
                        <h4 className="font-bold text-zinc-900 text-sm md:text-base truncate">{item.produto?.nome || item.produto_id}</h4>
                        <p className="text-xs text-zinc-500 font-medium">{formatCurrency(item.preco_unitario)}</p>
                      </div>
                      
                      <div className="flex items-center gap-3 md:gap-4">
                        {profile?.role === 'admin' && (
                          <button
                            onClick={() => handleRemoveOneFromProduct(item.key)}
                            disabled={removingProductKeys.includes(item.key)}
                            className="w-8 h-8 flex items-center justify-center rounded-full bg-zinc-100 text-zinc-600 hover:bg-orange-100 hover:text-orange-600 transition disabled:opacity-40"
                            aria-label="Remover quantidade"
                          >
                            <Minus size={14} />
                          </button>
                        )}
                        <div className="px-3 py-2 bg-zinc-100 rounded-2xl text-xs md:text-sm font-bold text-zinc-700">
                          x{item.quantidade}
                        </div>
                        <div className="text-right min-w-[60px] md:min-w-[80px]">
                          <p className="font-bold text-zinc-900 text-sm md:text-base">{formatCurrency(item.subtotal)}</p>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="p-4 md:p-6 bg-zinc-50 space-y-2">
                <div className="flex justify-between items-center text-xs md:text-sm">
                  <span className="text-zinc-500 font-bold uppercase tracking-widest">Subtotal</span>
                  <span className="font-bold text-zinc-900">
                    {formatCurrency(comanda.comanda_itens.reduce((acc: number, i: any) => acc + Number(i.subtotal), 0))}
                  </span>
                </div>
                {comanda.desconto > 0 && (
                  <div className="flex justify-between items-center text-xs md:text-sm text-red-600">
                    <span className="font-bold uppercase tracking-widest">Desconto</span>
                    <span className="font-bold">-{formatCurrency(comanda.desconto)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-2 border-t border-zinc-200">
                  <span className="text-zinc-500 font-bold uppercase tracking-widest text-xs">Total</span>
                  <span className="md:text-2xl font-black text-orange-600 text-lg">{formatCurrency(comanda.total)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Ações Rápidas - Desktop */}
          <div className="hidden md:flex flex-col space-y-4">
            <Button className="w-full h-14 text-base" onClick={() => setIsAddingItem(true)}>
              <Plus size={20} className="mr-2" />
              Lançar Itens
            </Button>
            {profile?.role === 'admin' && (
              <Button variant="outline" className="w-full h-14 text-base" onClick={() => {
                setDiscountValue(comanda.desconto?.toString() || '');
                setErrorMessage(null);
                setIsApplyingDiscount(true);
              }}>
                <Minus size={20} className="mr-2" />
                Desconto
              </Button>
            )}
            {comanda.status !== 'pendente_aprovacao' ? (
              <Button variant="secondary" className="w-full h-14 text-base" onClick={startClosing}>
                <CreditCard size={20} className="mr-2" />
                {profile?.role === 'admin' ? 'Fechar' : 'Solicitar fechamento'}
              </Button>
            ) : profile?.role === 'admin' ? (
              <div className="grid grid-cols-2 gap-2">
                <Button className="w-full h-14" onClick={async () => {
                  if (!id || !user) return;
                  await comandaService.approveCloseComanda(id, user.id);
                  navigate('/comandas');
                }}>Aprovar</Button>
                <Button variant="outline" className="w-full h-14" onClick={async () => {
                  if (!id) return;
                  await comandaService.rejectCloseComanda(id);
                  fetchData();
                }}>Devolver</Button>
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center text-sm font-bold text-amber-800">
                Aguardando aprovação do administrador
              </div>
            )}
            {profile?.role === 'admin' && (
              <Button variant="ghost" className="w-full text-red-500 text-base" onClick={() => setShowCancelConfirm(true)}>
                Cancelar
              </Button>
            )}
          </div>
        </div>

        {/* Barra de Ações Flutuante - Mobile */}
        <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-zinc-100 shadow-lg p-3 space-y-2">
          <div className={`grid gap-2 ${profile?.role === 'admin' ? 'grid-cols-3' : 'grid-cols-1'}`}>
            <Button variant="secondary" size="sm" onClick={() => setIsAddingItem(true)}>
              <Plus size={16} className="mr-1" />
              {profile?.role === 'admin' ? 'Itens' : 'Adicionar Itens'}
            </Button>
            {profile?.role === 'admin' && (
              <Button variant="outline" size="sm" onClick={() => {
                setDiscountValue(comanda.desconto?.toString() || '');
                setErrorMessage(null);
                setIsApplyingDiscount(true);
              }}>
                <Minus size={16} className="mr-1" />
                Desc.
              </Button>
            )}
            {comanda.status !== 'pendente_aprovacao' ? (
              <Button size="sm" onClick={startClosing}>
                <CreditCard size={16} className="mr-1" />
                {profile?.role === 'admin' ? 'Fechar' : 'Solicitar'}
              </Button>
            ) : (
              <Button size="sm" variant="outline" disabled>
                Aguardando aprovação
              </Button>
            )}
          </div>
          {profile?.role === 'admin' && (
            <Button variant="ghost" className="w-full text-red-500 text-xs" onClick={() => setShowCancelConfirm(true)}>
              Cancelar Comanda
            </Button>
          )}
        </div>

        {/* Modais de Confirmação */}
        {showCancelConfirm && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-sm">
            <div className="bg-white w-full max-w-sm rounded-[32px] p-8 text-center">
              <h3 className="text-xl font-black text-zinc-900 mb-2">Cancelar Comanda?</h3>
              <p className="text-zinc-500 mb-6">Esta ação não pode ser desfeita.</p>
              <div className="flex flex-col gap-2">
                <Button variant="danger" onClick={handleCancelComanda}>Sim, Cancelar</Button>
                <Button variant="ghost" onClick={() => setShowCancelConfirm(false)}>Voltar</Button>
              </div>
            </div>
          </div>
        )}

        {showDeleteConfirm && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-sm">
            <div className="bg-white w-full max-w-sm rounded-[32px] p-8 text-center">
              <h3 className="text-xl font-black text-zinc-900 mb-2">Excluir Comanda?</h3>
              <p className="text-zinc-500 mb-6">A comanda será removida permanentemente do sistema.</p>
              <div className="flex flex-col gap-2">
                <Button variant="danger" onClick={handleDeleteComanda}>Sim, Excluir</Button>
                <Button variant="ghost" onClick={() => setShowDeleteConfirm(false)}>Cancelar</Button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Adicionar Itens */}
        {isAddingItem && (
          <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-4 bg-zinc-950/80 backdrop-blur-sm no-print">
            <div className="bg-white w-full max-w-2xl h-[95vh] md:h-auto md:max-h-[85vh] rounded-t-[32px] md:rounded-[32px] flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-300">
              <div className="p-4 md:p-6 border-b border-zinc-100 flex items-center justify-between sticky top-0 bg-white z-10">
                <h2 className="text-lg md:text-2xl font-black text-zinc-900">Adicionar Produtos</h2>
                <button 
                  onClick={() => {
                    setIsAddingItem(false);
                    setSearchTerm('');
                    setDraftQuantities({});
                  }} 
                  className="p-2 hover:bg-zinc-100 rounded-full"
                >
                  <ChevronLeft size={24} className="rotate-[-90deg] md:rotate-0" />
                </button>
              </div>
              
              <div className="p-4 border-b border-zinc-100 sticky top-[60px] md:top-[72px] bg-white z-10">
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" size={18} />
                  <input
                    type="text"
                    placeholder="Buscar..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    autoFocus
                    className="w-full bg-zinc-50 border border-zinc-200 h-10 md:h-12 pl-12 pr-4 rounded-xl outline-none focus:ring-2 focus:ring-orange-500 text-sm"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 md:p-4 space-y-6">
                {filteredProducts.length === 0 ? (
                  <div className="text-center py-12 text-zinc-400">
                    Nenhum produto encontrado
                  </div>
                ) : (
                  Object.entries(groupedProducts).map(([category, items]) => (
                    <div key={category} className="space-y-3">
                      <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest px-1">
                        {category}
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 md:gap-3">
                        {items.map(product => {
                          const draftQuantity = draftQuantities[product.id] || 0;
                          return (
                            <div
                              key={product.id}
                              className={`flex items-center gap-3 p-3 md:p-4 rounded-2xl border transition-all ${draftQuantity > 0 ? 'border-orange-500 bg-orange-50' : 'border-zinc-100 bg-zinc-50'}`}
                            >
                              <button
                                type="button"
                                onClick={() => handleAddItem(product)}
                                className="flex-1 min-w-0 text-left"
                              >
                                <h4 className="font-bold text-zinc-900 text-sm md:text-base line-clamp-2">{product.nome}</h4>
                                <p className="text-sm md:text-base text-orange-600 font-bold">{formatCurrency(product.preco)}</p>
                              </button>
                              <div className="grid grid-cols-[36px_40px_36px] items-center text-center flex-shrink-0">
                                <button
                                  type="button"
                                  aria-label={`Remover uma unidade de ${product.nome}`}
                                  disabled={draftQuantity === 0}
                                  onClick={() => removeDraftItem(product.id)}
                                  className="h-9 w-9 rounded-lg border border-zinc-200 bg-white flex items-center justify-center disabled:opacity-40"
                                >
                                  <Minus size={16} />
                                </button>
                                <span className="font-black text-zinc-900 tabular-nums">{draftQuantity}</span>
                                <button
                                  type="button"
                                  aria-label={`Adicionar uma unidade de ${product.nome}`}
                                  onClick={() => handleAddItem(product)}
                                  className="h-9 w-9 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center active:scale-95"
                                >
                                  <Plus size={18} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="border-t border-zinc-100 bg-white p-3 md:p-4 flex gap-3 items-center">
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-zinc-500 font-bold uppercase tracking-widest">Pré-lançamento</p>
                  <p className="font-black text-zinc-900">
                    {Object.values(draftQuantities).reduce((sum, quantity) => sum + quantity, 0)} itens ·{' '}
                    {formatCurrency(Object.entries(draftQuantities).reduce((sum, [productId, quantity]) => {
                      const product = products.find(item => item.id === productId);
                      return sum + (product?.preco || 0) * quantity;
                    }, 0))}
                  </p>
                </div>
                <Button
                  className="flex-shrink-0"
                  disabled={Object.values(draftQuantities).reduce((sum, quantity) => sum + quantity, 0) === 0 || isConfirmingDraft}
                  onClick={handleConfirmDraft}
                >
                  {isConfirmingDraft ? 'Adicionando...' : 'Adicionar à comanda'}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Desconto */}
        {isApplyingDiscount && (
          <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-sm no-print">
            <div className="bg-white w-full max-w-sm rounded-[32px] p-6 md:p-8 shadow-2xl">
              <h2 className="text-xl md:text-2xl font-black text-zinc-900 mb-4">Aplicar Desconto</h2>
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Valor (R$)</label>
                  <input
                    type="number"
                    min="0"
                    max={(comanda?.comanda_itens || []).reduce((sum: number, item: any) => sum + Number(item.subtotal || 0), 0)}
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="w-full bg-zinc-50 border border-zinc-200 h-12 px-4 rounded-xl outline-none focus:ring-2 focus:ring-orange-500"
                    placeholder="0,00"
                  />
                </div>
                {errorMessage && <p className="text-sm font-medium text-red-600">{errorMessage}</p>}
                <div className="flex flex-col gap-2">
                  <Button onClick={handleApplyDiscount}>Aplicar</Button>
                  <Button variant="ghost" onClick={() => setIsApplyingDiscount(false)}>Cancelar</Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Modal Fechamento */}
        {isClosing && (
          <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-sm no-print">
            <div className="bg-white w-full max-w-md rounded-[32px] p-6 md:p-8 shadow-2xl">
              <div className="relative text-center mb-8">
                <button
                  type="button"
                  onClick={() => {
                    setIsClosing(false);
                    setPaymentEntries([]);
                  }}
                  className="absolute right-0 top-0 p-3 rounded-full text-zinc-500 hover:bg-zinc-100"
                >
                  X
                </button>
                <div className="w-16 md:w-20 h-16 md:h-20 bg-orange-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <CreditCard size={32} className="text-orange-600" />
                </div>
                <h2 className="text-xl md:text-2xl font-black text-zinc-900">Fechar Comanda</h2>
                <p className="text-xs md:text-sm text-zinc-500 font-medium mt-2">Escolha o pagamento ou volte para lançar produtos.</p>
                <p className="text-xs md:text-sm text-zinc-500 font-medium mt-2">Total: <span className="text-orange-600 font-black text-lg md:text-2xl">{formatCurrency(comanda.total)}</span></p>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2">
                  <button type="button" onClick={() => updatePaymentTarget('total')} className={`rounded-xl border p-3 text-left ${paymentTarget === 'total' ? 'border-orange-500 bg-orange-50' : 'border-zinc-200'}`}>
                    <span className="block text-xs text-zinc-500">Total</span>
                    <span className="font-bold text-zinc-900">{formatCurrency(billTotal)}</span>
                  </button>
                  <button type="button" onClick={() => updatePaymentTarget('service')} className={`rounded-xl border p-3 text-left ${paymentTarget === 'service' ? 'border-orange-500 bg-orange-50' : 'border-zinc-200'}`}>
                    <span className="block text-xs text-zinc-500">Com 10%</span>
                    <span className="font-bold text-zinc-900">{formatCurrency(totalWith10Percent)}</span>
                  </button>
                  <button type="button" onClick={() => updatePaymentTarget('custom')} className={`rounded-xl border p-3 text-left ${paymentTarget === 'custom' ? 'border-orange-500 bg-orange-50' : 'border-zinc-200'}`}>
                    <span className="block text-xs text-zinc-500">Outro valor</span>
                    <span className="font-bold text-zinc-900">Digitar</span>
                  </button>
                </div>

                {paymentTarget === 'custom' && (
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Valor desejado (mínimo {formatCurrency(billTotal)})</label>
                    <input
                      type="number"
                      min={billTotal}
                      step="0.01"
                      value={customPaymentTarget}
                      onChange={(event) => updateCustomPaymentTarget(event.target.value)}
                      className="w-full bg-white border border-zinc-200 h-12 px-4 rounded-xl outline-none focus:ring-2 focus:ring-orange-500"
                      placeholder="R$ 0,00"
                    />
                  </div>
                )}

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-zinc-900">Formas de pagamento</h3>
                    <Button variant="outline" size="sm" onClick={() => setPaymentEntries(current => [...current, { forma_pagamento: 'Pix', valor: '' }])}>
                      <Plus size={16} className="mr-1" /> Adicionar
                    </Button>
                  </div>
                  {paymentEntries.map((entry, index) => (
                    <div key={index} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 items-center">
                      <select
                        value={entry.forma_pagamento}
                        onChange={(event) => setPaymentEntries(current => current.map((payment, paymentIndex) => paymentIndex === index ? { ...payment, forma_pagamento: event.target.value as PaymentMethod } : payment))}
                        className="h-11 min-w-0 rounded-xl border border-zinc-200 bg-white px-3 text-sm"
                      >
                        <option value="Dinheiro">Dinheiro</option>
                        <option value="Pix">Pix</option>
                        <option value="Cartão">Cartão</option>
                      </select>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={entry.valor}
                        onChange={(event) => setPaymentEntries(current => current.map((payment, paymentIndex) => paymentIndex === index ? { ...payment, valor: event.target.value } : payment))}
                        className="h-11 min-w-0 rounded-xl border border-zinc-200 bg-white px-3 text-sm"
                        placeholder="Valor R$"
                      />
                      {paymentEntries.length > 1 && (
                        <button type="button" aria-label="Remover forma de pagamento" onClick={() => setPaymentEntries(current => current.filter((_, paymentIndex) => paymentIndex !== index))} className="p-2 text-zinc-500 hover:text-red-600">
                          <Trash2 size={18} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="space-y-2 border-t border-zinc-200 pt-3 text-sm">
                  <div className="flex justify-between font-bold text-zinc-700">
                    <span>Pago</span>
                    <span>{formatCurrency(amountPaid)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-orange-700">
                    <span>Falta pagar</span>
                    <span>{formatCurrency(remainingAmount)}</span>
                  </div>
                  <div className="flex justify-between text-zinc-600">
                    <span>Taxa de serviço estimada</span>
                    <span>{formatCurrency(serviceFeeAmount)}</span>
                  </div>
                </div>
                {errorMessage && <p className="text-sm font-medium text-red-600">{errorMessage}</p>}
                <Button className="w-full" disabled={!canConfirmPayment || isSubmittingClose} onClick={handleConfirmPayment}>
                  {isSubmittingClose ? 'Enviando solicitação...' : 'Confirmar pagamento'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
