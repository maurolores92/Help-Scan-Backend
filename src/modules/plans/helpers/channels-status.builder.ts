import { WhatsappConnectionStatus } from '../../channels/models/company-whatsapp-channel.model';
import { CompanyChannelsStatusSummary } from './quota-calculator.helper';

interface ChannelSnapshot {
  isActive: boolean;
}

interface WhatsappChannelSnapshot extends ChannelSnapshot {
  connectionStatus: string;
}

/**
 * Estado de los canales de ingesta de una compañía: habilitado en el plan, configurado y activo.
 */
export const buildChannelsStatusSummary = (
  companyEnabledModules: unknown,
  channels: {
    email?: ChannelSnapshot;
    whatsapp?: WhatsappChannelSnapshot;
    telegram?: ChannelSnapshot;
  },
): CompanyChannelsStatusSummary => {
  const enabledModules = Array.isArray(companyEnabledModules) ? (companyEnabledModules as string[]) : [];
  const { email, whatsapp, telegram } = channels;
  const whatsappEnabled = enabledModules.includes('whatsapp');
  const emailEnabled = enabledModules.includes('email');
  const telegramEnabled = enabledModules.includes('telegram');

  return {
    enabledModules,
    whatsapp: {
      enabledInPlan: whatsappEnabled,
      configured: Boolean(whatsapp),
      active:
        whatsappEnabled &&
        Boolean(whatsapp?.isActive) &&
        whatsapp?.connectionStatus === WhatsappConnectionStatus.CONNECTED,
      status: whatsapp?.connectionStatus || 'DISCONNECTED',
    },
    email: {
      enabledInPlan: emailEnabled,
      configured: Boolean(email),
      active: emailEnabled && Boolean(email?.isActive),
    },
    telegram: {
      enabledInPlan: telegramEnabled,
      configured: Boolean(telegram),
      active: telegramEnabled && Boolean(telegram?.isActive),
    },
  };
};
