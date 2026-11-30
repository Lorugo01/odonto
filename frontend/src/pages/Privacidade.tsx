import { Link } from "react-router-dom";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { useAuthStore } from "../store/auth";

/**
 * Política de privacidade (LGPD). Texto-base: deve ser revisado pelo jurídico
 * antes do uso comercial e ajustado aos dados reais de cada clínica.
 */
export default function Privacidade() {
  const publicClinic = useAuthStore((s) => s.publicClinic);
  const sessionClinic = useAuthStore((s) => s.user?.clinicName);
  const clinic = publicClinic?.name || sessionClinic || "a clínica";

  return (
    <div className="min-h-screen bg-canvas px-4 py-8">
      <article className="mx-auto max-w-3xl rounded-xl border border-line bg-surface p-6 shadow-card sm:p-10">
        <Link to="/login" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-primary">
          <ArrowLeft size={15} />
          Voltar
        </Link>
        <h1 className="mb-1 flex items-center gap-2 text-2xl font-bold text-ink">
          <ShieldCheck size={24} className="text-primary" />
          Política de privacidade
        </h1>
        <p className="mb-6 text-sm text-ink-muted">Em conformidade com a Lei nº 13.709/2018 (LGPD).</p>

        <div className="space-y-5 text-sm leading-relaxed text-ink">
          <section>
            <h2 className="mb-1 font-semibold">1. Quem trata os seus dados</h2>
            <p>
              A controladora dos seus dados é <strong>{clinic}</strong>, responsável pelo seu atendimento. A
              empresa que fornece este sistema atua como operadora: armazena e processa os dados apenas para
              que a clínica preste o serviço, seguindo as instruções dela.
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-semibold">2. Quais dados coletamos</h2>
            <p>
              Dados de identificação e contato (nome, e-mail, telefone, CPF, endereço, data de nascimento),
              dados de saúde (anamnese, alergias, odontograma, evoluções clínicas, prescrições, atestados e
              orçamentos) e registros de uso do sistema (data e autor de cada alteração).
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-semibold">3. Para que usamos</h2>
            <p>
              Para agendar e realizar o seu atendimento odontológico, manter o prontuário exigido pelo
              Conselho Federal de Odontologia, emitir documentos clínicos, enviar avisos sobre consultas e
              orçamentos e cumprir obrigações legais. Dados de saúde são tratados com base na tutela da saúde
              e no seu consentimento (arts. 7º e 11 da LGPD).
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-semibold">4. Com quem compartilhamos</h2>
            <p>
              Somente com a equipe da clínica envolvida no seu atendimento, com o fornecedor do sistema e de
              infraestrutura (hospedagem e envio de e-mails) e com terceiros quando exigido por lei ou por
              você autorizado (por exemplo, convênio). Não vendemos dados.
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-semibold">5. Por quanto tempo guardamos</h2>
            <p>
              O prontuário odontológico é guardado pelo prazo mínimo exigido pelas normas do CFO (20 anos a
              partir do último registro). Por isso, mesmo a pedido, ele não pode ser apagado antes desse
              prazo; os demais dados podem ser excluídos quando deixarem de ser necessários.
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-semibold">6. Seus direitos</h2>
            <p>
              Você pode confirmar o tratamento, acessar e baixar seus dados (menu Documentos → "Baixar meus
              dados"), corrigir informações, revogar o consentimento e pedir informações sobre compartilhamento.
              Para isso, fale com {clinic}.
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-semibold">7. Segurança</h2>
            <p>
              Acesso por senha individual, permissões por função (o prontuário é visível só ao corpo clínico),
              conexão criptografada, registro de auditoria de todas as alterações e cópias de segurança
              diárias.
            </p>
          </section>
        </div>
      </article>
    </div>
  );
}
