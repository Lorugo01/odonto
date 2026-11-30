import { Navigate, Route, Routes } from "react-router-dom";
import { ProtectedRoute, RoleRoute } from "./components/ProtectedRoute";
import { AppLayout } from "./components/layout/AppLayout";
import { BrandTheme } from "./components/brand/BrandTheme";
import Login from "./pages/Login";
import Cadastro from "./pages/Cadastro";
import EsqueciSenha from "./pages/EsqueciSenha";
import Privacidade from "./pages/Privacidade";
import RedefinirSenha from "./pages/RedefinirSenha";
import ConfirmarEmail from "./pages/ConfirmarEmail";
import { DefaultRedirect } from "./pages/DefaultRedirect";
import Dashboard from "./pages/Dashboard";
import Agenda from "./pages/Agenda";
import Pacientes from "./pages/Pacientes";
import PacienteDetalhe from "./pages/PacienteDetalhe";
import Documentos from "./pages/Documentos";
import DocumentoImpressao from "./pages/DocumentoImpressao";
import Tratamentos from "./pages/Tratamentos";
import Equipe from "./pages/Equipe";
import Configuracoes from "./pages/Configuracoes";
import InicioPaciente from "./pages/InicioPaciente";
import Consultas from "./pages/Consultas";
import Agendar from "./pages/Agendar";
import MeusDocumentos from "./pages/MeusDocumentos";
import Auditoria from "./pages/Auditoria";
import MeusOrcamentos from "./pages/MeusOrcamentos";
import Financeiro from "./pages/Financeiro";
import ConfirmarConsulta from "./pages/ConfirmarConsulta";
import VerificarDocumento from "./pages/VerificarDocumento";
import Landing from "./pages/Landing";
import Comecar from "./pages/Comecar";
import Assinatura from "./pages/Assinatura";
import AcessoPausado from "./pages/AcessoPausado";
import { useAuthStore } from "./store/auth";
import { PlatformLayout } from "./pages/plataforma/PlatformLayout";
import PlataformaClinicas from "./pages/plataforma/PlataformaClinicas";
import PlataformaClinica from "./pages/plataforma/PlataformaClinica";
import PlataformaPlanos from "./pages/plataforma/PlataformaPlanos";

export default function App() {
  return (
    <>
      <BrandTheme />
      <Routes>
      {/* Site público: apresentação, planos e cadastro com teste grátis */}
      <Route path="/" element={<Home />} />
      <Route path="/comecar" element={<Comecar />} />
      <Route path="/login" element={<Login />} />
      <Route path="/cadastro" element={<Cadastro />} />
      <Route path="/esqueci-senha" element={<EsqueciSenha />} />
      <Route path="/privacidade" element={<Privacidade />} />
      <Route path="/redefinir-senha" element={<RedefinirSenha />} />
      <Route path="/confirmar-email" element={<ConfirmarEmail />} />
      {/* Link do lembrete: o paciente confirma sem precisar entrar */}
      <Route path="/confirmar" element={<ConfirmarConsulta />} />
      {/* Conferência pública do código impresso nos documentos */}
      <Route path="/verificar" element={<VerificarDocumento />} />
      <Route path="/verificar/:code" element={<VerificarDocumento />} />
      <Route element={<ProtectedRoute />}>
        {/* Fora do AppLayout: a folha de impressão não leva menu nem cabeçalho */}
        <Route path="/documentos/:id/imprimir" element={<DocumentoImpressao />} />
        <Route path="/acesso-pausado" element={<AcessoPausado />} />
        {/* Administração geral do SaaS: layout próprio, fora da clínica */}
        <Route element={<PlatformLayout />}>
          <Route path="/plataforma" element={<PlataformaClinicas />} />
          <Route path="/plataforma/clinicas/:id" element={<PlataformaClinica />} />
          <Route path="/plataforma/planos" element={<PlataformaPlanos />} />
        </Route>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/agenda" element={<Agenda />} />
          <Route path="/pacientes" element={<Pacientes />} />
          <Route path="/pacientes/:id" element={<PacienteDetalhe />} />
          <Route path="/documentos" element={<Documentos />} />

          {/* Catálogo, tratamentos e permissões */}
          <Route element={<RoleRoute allow={["CLINIC_ADMIN"]} />}>
            <Route path="/equipe" element={<Equipe />} />
            <Route path="/configuracoes" element={<Configuracoes />} />
            <Route path="/auditoria" element={<Auditoria />} />
            <Route path="/assinatura" element={<Assinatura />} />
          </Route>
          <Route element={<RoleRoute allow={["CLINIC_ADMIN", "RECEPTION"]} />}>
            <Route path="/financeiro" element={<Financeiro />} />
          </Route>
          <Route element={<RoleRoute allow={["CLINIC_ADMIN", "DENTIST"]} />}>
            <Route path="/tratamentos" element={<Tratamentos />} />
          </Route>
          <Route path="/servicos" element={<Navigate to="/tratamentos" replace />} />

          <Route path="/inicio" element={<InicioPaciente />} />
          <Route path="/consultas" element={<Consultas />} />
          <Route path="/agendar" element={<Agendar />} />
          <Route path="/meus-orcamentos" element={<MeusOrcamentos />} />
          <Route path="/meus-documentos" element={<MeusDocumentos />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}

/** Visitante vê o site; quem já está logado vai direto para a sua tela inicial. */
function Home() {
  const user = useAuthStore((s) => s.user);
  return user ? <DefaultRedirect /> : <Landing />;
}
