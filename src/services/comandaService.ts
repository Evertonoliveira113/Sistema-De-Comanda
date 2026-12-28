import { supabase } from './supabaseClient';
import { Comanda, ComandaItem, Payment } from '../types/database.types';

export const comandaService = {
  async getActiveComandas() {
    const { data, error } = await supabase
      .from('comandas')
      .select('*, usuario:usuarios(nome), pagamentos(forma_pagamento, valor)')
      .in('status', ['aberta', 'pendente_aprovacao'])
      .order('numero_comanda');
    if (error) throw error;
    return data as Comanda[];
  },

  async getComandaById(id: string) {
    const { data, error } = await supabase
      .from('comandas')
      .select('*, comanda_itens(*, produto:produtos(*))')
      .eq('id', id)
      .single();
    if (error) throw error;
    return data;
  },

  async openComanda(numero_comanda: number, usuario_id: string, tipo_comanda: 'local' | 'retirada') {
    const { data, error } = await supabase
      .from('comandas')
      .insert([{
        numero_comanda,
        usuario_id,
        tipo_comanda,
        status: 'aberta',
        data_abertura: new Date().toISOString()
      }])
      .single();

    if (error) throw error;
    return data;
  },

  async isNumeroComandaTaken(numero: number) {
    const { data, error } = await supabase
      .from('comandas')
      .select('id')
      .eq('numero_comanda', numero)
      .in('status', ['aberta', 'pendente_aprovacao'])
      .limit(1);
    if (error) throw error;
    return Array.isArray(data) && data.length > 0;
  },

  async addItem(
    comandaId: string,
    produtoId: string,
    quantidade: number,
    precoUnitario: number,
    opcoes?: { precisa_prato: boolean; acompanhamentos: string[] }
  ) {
    // Verificar se o produto está ativo
    const { data: produto, error: produtoError } = await supabase
      .from('produtos')
      .select('ativo')
      .eq('id', produtoId)
      .single();

    if (produtoError) throw produtoError;

    if (!produto.ativo) {
      throw new Error('Produto inativo');
    }

    // Normalizar opcoes (aceita qualquer lista enviada pelo front-end)
    const normalizedOpcoes = opcoes ?? { precisa_prato: false, acompanhamentos: [] };

    if (typeof normalizedOpcoes.precisa_prato !== 'boolean') {
      throw new Error('Campo precisa_prato deve ser booleano');
    }

    if (!Array.isArray(normalizedOpcoes.acompanhamentos)) {
      throw new Error('Campo acompanhamentos deve ser um array de strings');
    }

    // Verificar se o produto já existe nesta comanda com as mesmas opções (compara JSONB)
    const { data: existingItems, error: checkError } = await supabase
      .from('comanda_itens')
      .select('id, quantidade, preco_unitario')
      .eq('comanda_id', comandaId)
      .eq('produto_id', produtoId)
      .eq('opcoes', normalizedOpcoes)
      .single();
    
    if (!checkError && existingItems) {
      // Produto já existe, apenas incrementa a quantidade
      const novaQuantidade = existingItems.quantidade + quantidade;
      const subtotal = novaQuantidade * existingItems.preco_unitario;
      
      const { error: updateError } = await supabase
        .from('comanda_itens')
        .update({ quantidade: novaQuantidade, subtotal })
        .eq('id', existingItems.id);
      
      if (updateError) throw updateError;
    } else {
      // Produto não existe, cria novo item
      const subtotal = quantidade * precoUnitario;
      const { error: insertError } = await supabase
        .from('comanda_itens')
        .insert([{
          comanda_id: comandaId,
          produto_id: produtoId,
          quantidade,
          preco_unitario: precoUnitario,
          subtotal,
          opcoes: normalizedOpcoes
        }]);
      
      if (insertError) {
        console.error('Erro ao inserir item na comanda:', insertError);
        throw insertError;
      }
    }
  },

  async addItems(
    comandaId: string,
    items: Array<{ produtoId: string; quantidade: number; precoUnitario: number; opcoes?: { precisa_prato: boolean; acompanhamentos: string[] } }>
  ) {
    for (const item of items) {
      await this.addItem(
        comandaId,
        item.produtoId,
        item.quantidade,
        item.precoUnitario,
        item.opcoes
      );
    }
  },

  async removeItem(itemId: string, comandaId: string) {
    const { error } = await supabase
      .from('comanda_itens')
      .delete()
      .eq('id', itemId);
    if (error) throw error;
  },

  async updateItemQuantity(itemId: string, comandaId: string, novaQuantidade: number, precoUnitario: number) {
    const subtotal = novaQuantidade * precoUnitario;
    const { error } = await supabase
      .from('comanda_itens')
      .update({ quantidade: novaQuantidade, subtotal })
      .eq('id', itemId);
    if (error) throw error;
  },

  async updateDiscount(comandaId: string, desconto: number) {
    if (!Number.isFinite(desconto) || desconto < 0) {
      throw new Error('O desconto deve ser um valor positivo.');
    }

    const { data: itens, error: itensError } = await supabase
      .from('comanda_itens')
      .select('subtotal')
      .eq('comanda_id', comandaId);
    if (itensError) throw itensError;

    const subtotal = (itens || []).reduce(
      (total: number, item: { subtotal: number | null }) => total + Number(item.subtotal || 0),
      0
    );
    if (desconto > subtotal) {
      throw new Error('O desconto não pode ser maior que o subtotal dos itens.');
    }

    const descontoNormalizado = Math.round(desconto * 100) / 100;
    const total = Math.max(0, Math.round((subtotal - descontoNormalizado) * 100) / 100);
    const { error } = await supabase
      .from('comandas')
      .update({ desconto: descontoNormalizado, total })
      .eq('id', comandaId);
    
    if (error) throw error;
  },

  async closeComanda(comandaId: string, pagamentos: Array<Pick<Payment, 'valor' | 'forma_pagamento'>>) {
    try {
      if (!pagamentos.length || pagamentos.some(pagamento => !Number.isFinite(pagamento.valor) || pagamento.valor <= 0)) {
        throw new Error('Informe valores positivos para todas as formas de pagamento.');
      }

      const { data: comanda, error: comandaError } = await supabase
        .from('comandas')
        .select('total, status')
        .eq('id', comandaId)
        .single();
      if (comandaError) throw comandaError;
      const valorPago = pagamentos.reduce((sum, pagamento) => sum + pagamento.valor, 0);
      if (valorPago + 0.001 < Number(comanda.total)) {
        throw new Error('A soma dos pagamentos não pode ser menor que o total da comanda.');
      }
      if (comanda.status !== 'aberta') {
        throw new Error('Esta comanda não está aberta.');
      }

      // 1. Registrar os pagamentos informados
      const { error: payError } = await supabase
        .from('pagamentos')
        .insert(pagamentos.map(pagamento => ({ ...pagamento, comanda_id: comandaId })));
      if (payError) {
        console.error('Erro ao registrar pagamento:', payError);
        throw payError;
      }

      // 2. Fechar comanda
      const { error: closeError } = await supabase
        .from('comandas')
        .update({ 
          status: 'fechada', 
          data_fechamento: new Date().toISOString() 
        })
        .eq('id', comandaId);
      if (closeError) {
        console.error('Erro ao fechar comanda no banco:', closeError);
        throw closeError;
      }
    } catch (error) {
      console.error('Erro completo no fechamento:', error);
      throw error;
    }
  },

  async requestCloseComanda(
    comandaId: string,
    pagamentos: Array<Pick<Payment, 'valor' | 'forma_pagamento'>>,
    solicitadoPor: string
  ) {
    if (!pagamentos.length || pagamentos.some(pagamento => !Number.isFinite(pagamento.valor) || pagamento.valor <= 0)) {
      throw new Error('Informe valores positivos para todas as formas de pagamento.');
    }

    const { data: comanda, error: comandaError } = await supabase
      .from('comandas')
      .select('total, status')
      .eq('id', comandaId)
      .single();
    if (comandaError) throw comandaError;

    const valorPago = pagamentos.reduce((sum, pagamento) => sum + pagamento.valor, 0);
    if (valorPago + 0.001 < Number(comanda.total)) {
      throw new Error('A soma dos pagamentos não pode ser menor que o total da comanda.');
    }
    if (comanda.status !== 'aberta') {
      throw new Error('Esta comanda não está aberta para solicitação.');
    }

    const solicitacaoEm = new Date().toISOString();
    const { error: updateError } = await supabase
      .from('comandas')
      .update({
        status: 'pendente_aprovacao',
        solicitacao_fechamento_em: solicitacaoEm,
        solicitado_por: solicitadoPor
      })
      .eq('id', comandaId)
      .eq('status', 'aberta');
    if (updateError) throw updateError;

    const { error: deleteError } = await supabase
      .from('pagamentos')
      .delete()
      .eq('comanda_id', comandaId);
    if (deleteError) {
      await supabase
        .from('comandas')
        .update({ status: 'aberta', solicitacao_fechamento_em: null, solicitado_por: null })
        .eq('id', comandaId);
      throw deleteError;
    }

    const { error: payError } = await supabase
      .from('pagamentos')
      .insert(pagamentos.map(pagamento => ({ ...pagamento, comanda_id: comandaId })));
    if (payError) {
      await supabase
        .from('comandas')
        .update({ status: 'aberta', solicitacao_fechamento_em: null, solicitado_por: null })
        .eq('id', comandaId);
      throw payError;
    }
  },

  async approveCloseComanda(comandaId: string, aprovadoPor: string) {
    const { data: comanda, error: comandaError } = await supabase
      .from('comandas')
      .select('status')
      .eq('id', comandaId)
      .single();
    if (comandaError) throw comandaError;
    if (comanda.status !== 'pendente_aprovacao') {
      throw new Error('Esta comanda não aguarda aprovação.');
    }

    const { error } = await supabase
      .from('comandas')
      .update({
        status: 'fechada',
        data_fechamento: new Date().toISOString(),
        aprovado_por: aprovadoPor,
        aprovado_em: new Date().toISOString()
      })
      .eq('id', comandaId);
    if (error) throw error;
  },

  async rejectCloseComanda(comandaId: string) {
    const { error: paymentsError } = await supabase
      .from('pagamentos')
      .delete()
      .eq('comanda_id', comandaId);
    if (paymentsError) throw paymentsError;

    const { error } = await supabase
      .from('comandas')
      .update({
        status: 'aberta',
        solicitacao_fechamento_em: null,
        solicitado_por: null,
        aprovado_por: null,
        aprovado_em: null
      })
      .eq('id', comandaId);
    if (error) throw error;
  },

  async cancelComanda(comandaId: string) {
    const { error } = await supabase
      .from('comandas')
      .update({ 
        status: 'cancelada',
        data_fechamento: new Date().toISOString()
      })
      .eq('id', comandaId);
    if (error) throw error;
  },

  async deleteComanda(comandaId: string) {
    // Itens serão deletados automaticamente por causa do ON DELETE CASCADE
    const { error } = await supabase
      .from('comandas')
      .delete()
      .eq('id', comandaId);
    if (error) throw error;
  }
};
