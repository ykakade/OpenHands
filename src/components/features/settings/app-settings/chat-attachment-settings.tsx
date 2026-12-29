import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import { SettingsInput } from "#/components/features/settings/settings-input";

// A path, not copy: it reads the same in every language.
const DIRECTORY_PLACEHOLDER = "artifacts/uploads";

interface ChatAttachmentSettingsProps {
  directory: string;
  isInvalid: boolean;
  onDirectoryChange: (directory: string) => void;
}

export function ChatAttachmentSettings({
  directory,
  isInvalid,
  onDirectoryChange,
}: ChatAttachmentSettingsProps) {
  const { t } = useTranslation("openhands");

  return (
    <div className="border-t border-border pt-6 mt-2">
      <h3 className="text-lg font-medium mb-2">
        {t(I18nKey.SETTINGS$CHAT_ATTACHMENTS)}
      </h3>
      <p
        id="chat-attachment-directory-description"
        className="mb-4 text-sm leading-5 text-tertiary-light"
      >
        {t(I18nKey.SETTINGS$CHAT_ATTACHMENTS_DESCRIPTION)}
      </p>
      <SettingsInput
        testId="chat-attachment-directory-input"
        name="chat-attachment-directory-input"
        type="text"
        label={t(I18nKey.SETTINGS$CHAT_ATTACHMENTS_DIRECTORY)}
        value={directory}
        onChange={onDirectoryChange}
        placeholder={DIRECTORY_PLACEHOLDER}
        ariaDescribedBy="chat-attachment-directory-description"
        error={
          isInvalid
            ? t(I18nKey.SETTINGS$CHAT_ATTACHMENTS_DIRECTORY_INVALID)
            : undefined
        }
        className="w-full min-w-0"
      />
    </div>
  );
}
