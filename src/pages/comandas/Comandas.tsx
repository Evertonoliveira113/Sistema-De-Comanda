import React, { useEffect, useRef, useState } from 'react';
import { Layout } from '../../components/Layout';
import { useComandas } from '../../hooks/useComandas';
import { Button } from '../../components/ui/Button';
import { formatCurrency } from '../../utils/formatCurrency';
import { Plus, Search, User, Hash, MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { comandaService } from '../../services/comandaService';
import { useAuth } from '../../hooks/useAuth';
import { playNotificationSound } from '../../utils/playNotificationSound';

export default function Comandas() {
  const { comandas, loading, refresh } = useComandas();
  const { user, profile } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newComanda, setNewComanda] = useState({ numero: '', tipo: 'local' as 'local' | 'retirada' });

  const previousPendingCount = useRef<number | null>(null);
  const pendingComandas = comandas.filter(c => c.status === 'pendente_aprovacao');
  const filteredComandas = comandas.filter(c =>
    c.status === 'aberta' && c.numero_comanda.toString().includes(searchTerm)
  );

  useEffect(() => {
    if (profile?.role !== 'admin') return;
    if (previousPendingCount.current !== null && pendingComandas.length > previousPendingCount.current) {
      playNotificationSound();
    }
    previousPendingCount.current = pendingComandas.length;
  }, [pendingComandas.length, profile?.role]);

  const handleOpenComanda = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const numeroDigitado = Number(newComanda.numero);
    if (!newComanda.numero.trim() || Number.isNaN(numeroDigitado) || numeroDigitado <= 0) {
      alert('Informe um número de comanda válido.');
      return;
    }

    if (!newComanda.tipo) {
      alert('Selecione se a comanda é Local ou Retirada.');
      return;
    }

    try {
      const jaExiste = await comandaService.isNumeroComandaTaken(numeroDigitado);
      if (jaExiste) {
        alert('Já existe uma comanda com este número!');
        return;
      }

      await comandaService.openComanda(numeroDigitado, user.id, newComanda.tipo);
      setIsModalOpen(false);
      setNewComanda({ numero: '', tipo: 'local' });
      refresh();
    } catch (error: any) {
      if (error.message?.includes('unique')) {
        alert('Já existe uma comanda com este número!');
      } else {
        alert('Erro ao abrir comanda');
      }
    }
  };

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black text-zinc-900 tracking-tight">Comandas</h1>
            <p className="text-zinc-500 font-medium">Gerencie os pedidos ativos.</p>
          </div>
          <Button onClick={() => setIsModalOpen(true)} className="w-full md:w-auto">
            <Plus size={20} className="mr-2" />
            Nova Comanda
          </Button>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" size={20} />
          <input
            type="text"
            placeholder="Buscar por número..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-white border border-zinc-200 h-14 pl-12 pr-4 rounded-2xl focus:ring-2 focus:ring-orange-500 outline-none transition-all shadow-sm"
          />
        </div>

        {profile?.role === 'admin' && pendingComandas.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-zinc-900">Aguardando aprovação</h2>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-800">
                {pendingComandas.length}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {pendingComandas.map(comanda => (
                <div key={comanda.id} className="rounded-[24px] border-2 border-amber-300 bg-amber-50 p-5">
                  <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-widest text-amber-700">Solicitação de fechamento</p>
                    <p className="text-2xl font-black text-zinc-900">Comanda #{comanda.numero_comanda}</p>
                    <p className="text-sm text-zinc-700"><strong>Garçom:</strong> {comanda.usuario?.nome || 'Não informado'}</p>
                    <p className="text-sm text-zinc-700"><strong>Total:</strong> {formatCurrency(comanda.total)}</p>
                    <p className="text-sm text-zinc-700">
                      <strong>Total pago:</strong>{' '}
                      {formatCurrency((comanda.pagamentos || []).reduce((sum: number, pagamento: any) => sum + Number(pagamento.valor || 0), 0))}
                    </p>
                    <div className="pt-2 border-t border-amber-200">
                      <p className="text-xs font-bold uppercase tracking-widest text-amber-700 mb-1">Forma de pagamento</p>
                      {(comanda.pagamentos || []).length > 0 ? (
                        (comanda.pagamentos || []).map((pagamento: any, index: number) => (
                          <p key={`${pagamento.forma_pagamento}-${index}`} className="text-sm font-semibold text-zinc-800">
                            {pagamento.forma_pagamento}: {formatCurrency(Number(pagamento.valor || 0))}
                          </p>
                        ))
                      ) : (
                        <p className="text-sm text-zinc-500">Não informado</p>
                      )}
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Button onClick={async () => {
                      if (!user) return;
                      await comandaService.approveCloseComanda(comanda.id, user.id);
                      refresh();
                    }}>Aprovar</Button>
                    <Button variant="outline" onClick={async () => {
                      await comandaService.rejectCloseComanda(comanda.id);
                      refresh();
                    }}>Devolver</Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Comandas Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="h-48 bg-white animate-pulse rounded-[24px] border border-zinc-100" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredComandas.map((comanda) => (
              <Link 
                key={comanda.id} 
                to={`/comandas/${comanda.id}`}
                className="bg-white p-6 rounded-[24px] border border-zinc-100 shadow-sm hover:shadow-md hover:border-orange-200 transition-all group"
              >
                <div className="flex justify-between items-start mb-4">
                  <div className="flex items-center gap-2">
                    <div className="bg-zinc-900 text-white w-10 h-10 rounded-xl flex items-center justify-center font-bold">
                      {comanda.numero_comanda}
                    </div>
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-zinc-400 uppercase tracking-widest">Status</span>
                      <span className="font-bold text-emerald-600">Ativa</span>
                    </div>
                  </div>
                  <div className="bg-emerald-50 text-emerald-600 text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-lg">
                    Aberta
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-500 font-medium">Total Acumulado</span>
                    <span className="font-bold text-zinc-900">{formatCurrency(comanda.total)}</span>
                  </div>
                  <div className="h-1.5 w-full bg-zinc-100 rounded-full overflow-hidden">
                    <div className="h-full bg-orange-500 w-full opacity-20" />
                  </div>
                  <div className="flex items-center gap-2 text-xs text-zinc-400 font-medium">
                    <User size={12} />
                    <span>Garçom: {comanda.usuario?.nome || 'Não informado'}</span>
                  </div>
                </div>

                <Button variant="secondary" className="w-full mt-6 group-hover:bg-orange-600 group-hover:border-orange-600">
                  Ver Detalhes
                </Button>
              </Link>
            ))}
          </div>
        )}

        {/* Modal Nova Comanda */}
        {isModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-sm">
            <div className="bg-white w-full max-w-md rounded-[32px] p-8 shadow-2xl animate-in zoom-in-95 duration-200">
              <h2 className="text-2xl font-black text-zinc-900 mb-6">Abrir Nova Comanda</h2>
              <form onSubmit={handleOpenComanda} className="space-y-6">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Tipo de Comanda</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['local', 'retirada'] as const).map((tipo) => (
                      <button
                        type="button"
                        key={tipo}
                        onClick={() => setNewComanda({ ...newComanda, tipo })}
                        className={`h-14 rounded-2xl border text-sm font-bold transition ${
                          newComanda.tipo === tipo
                            ? 'bg-orange-600 text-white border-orange-600'
                            : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                        }`}
                      >
                        {tipo === 'local' ? 'Local' : 'Retirada'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Número da Comanda</label>
                  <div className="relative">
                    <Hash className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" size={18} />
                    <input
                      type="number"
                      required
                      value={newComanda.numero}
                      onChange={(e) => setNewComanda({ ...newComanda, numero: e.target.value })}
                      className="w-full bg-zinc-50 border border-zinc-200 h-14 pl-12 pr-4 rounded-2xl focus:ring-2 focus:ring-orange-500 outline-none text-lg font-bold"
                      placeholder="Ex: 42"
                    />
                  </div>
                </div>

                <div className="flex gap-3 pt-4">
                  <Button type="button" variant="ghost" className="flex-1" onClick={() => setIsModalOpen(false)}>
                    Cancelar
                  </Button>
                  <Button type="submit" className="flex-1">
                    Abrir Comanda
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
