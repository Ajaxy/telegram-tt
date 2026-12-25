import { memo, useCallback } from '../../lib/teact/teact';
import { getActions } from '../../global';

import type {
  ApiInvoice,
  ApiLabeledPrice,
  ApiPaymentCredentials,
  ApiWebDocument,
} from '../../api/types';
import type { FormEditDispatch } from '../../hooks/reducers/usePaymentReducer';
import type { IconName } from '../../types/icons';
import type { LangFn } from '../../util/localization';
import { PaymentStep } from '../../types';

import { getWebDocumentHash } from '../../global/helpers';
import buildClassName from '../../util/buildClassName';
import { formatCurrency } from '../../util/formatCurrency';
import renderText from '../common/helpers/renderText';

import useLang from '../../hooks/useLang';
import useMedia from '../../hooks/useMedia';
import useMediaTransition from '../../hooks/useMediaTransition';

import SafeLink from '../common/SafeLink';
import Island from '../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../gili/layout/Row';
import CheckboxField from '../gili/templates/CheckboxField';
import Skeleton from '../ui/placeholder/Skeleton';

import styles from './Checkout.module.scss';

export type OwnProps = {
  title: string;
  description: string;
  photo?: ApiWebDocument;
  invoice: ApiInvoice;
  checkoutInfo?: {
    paymentMethod?: string;
    paymentProvider?: string;
    shippingAddress?: string;
    name?: string;
    email?: string;
    phone?: string;
    shippingMethod?: string;
  };
  totalPrice?: number;
  needAddress?: boolean;
  hasShippingOptions?: boolean;
  tipAmount?: number;
  shippingPrices?: ApiLabeledPrice[];
  isTosAccepted?: boolean;
  dispatch?: FormEditDispatch;
  onAcceptTos?: (isAccepted: boolean) => void;
  savedCredentials?: ApiPaymentCredentials[];
  isPaymentFormUrl?: boolean;
  botName?: string;
};

const Checkout = ({
  title,
  description,
  photo,
  invoice,
  shippingPrices,
  checkoutInfo,
  totalPrice,
  isTosAccepted,
  dispatch,
  onAcceptTos,
  tipAmount,
  needAddress,
  hasShippingOptions,
  savedCredentials,
  isPaymentFormUrl,
  botName,
}: OwnProps) => {
  const { setPaymentStep } = getActions();

  const lang = useLang();
  const isInteractive = Boolean(dispatch);

  const {
    termsUrl, suggestedTipAmounts, maxTipAmount,
  } = invoice || {};
  const {
    paymentMethod,
    paymentProvider,
    shippingAddress,
    name,
    email,
    phone,
    shippingMethod,
  } = (checkoutInfo || {});

  const photoUrl = useMedia(getWebDocumentHash(photo));

  const { ref } = useMediaTransition<HTMLImageElement>({
    hasMediaData: Boolean(photoUrl),
  });

  const handleTipsClick = useCallback((tips: number) => {
    dispatch!({ type: 'setTipAmount', payload: maxTipAmount ? Math.min(tips, maxTipAmount) : tips });
  }, [dispatch, maxTipAmount]);

  const handlePaymentMethodClick = useCallback(() => {
    setPaymentStep({ step: savedCredentials?.length ? PaymentStep.SavedPayments : PaymentStep.PaymentInfo });
  }, [savedCredentials?.length, setPaymentStep]);

  const handleInfoClick = useCallback(() => {
    setPaymentStep({ step: PaymentStep.ShippingInfo });
  }, [setPaymentStep]);

  const handleShippingMethodClick = useCallback(() => {
    setPaymentStep({ step: PaymentStep.Shipping });
  }, [setPaymentStep]);

  function renderTips() {
    return (
      <>
        {renderPaymentItem(
          lang, lang(isInteractive ? 'PaymentTipOptional' : 'PaymentTip'), tipAmount!, invoice.currency,
        )}
        <div className={styles.tipsList}>
          {suggestedTipAmounts!.map((tip) => (
            <div
              key={tip}
              className={buildClassName(styles.tipsItem, tip === tipAmount && styles.tipsItem_active)}
              onClick={dispatch ? () => handleTipsClick(tip === tipAmount ? 0 : tip) : undefined}
            >
              {formatCurrency(lang, tip, invoice.currency, { shouldOmitFractions: true })}
            </div>
          ))}
        </div>
      </>
    );
  }

  function renderTos(url: string) {
    return (
      <Island>
        <CheckboxField
          label={lang('PaymentCheckoutAcceptTerms', {
            bot: botName,
            link: (
              <SafeLink
                url={url}
                text={lang('PaymentCheckoutAcceptTermsLink')}
                isRtl={lang.isRtl}
                isNestedControl
              />
            ),
          }, { withNodes: true })}
          name="checkout_tos"
          checked={Boolean(isTosAccepted)}
          onChange={onAcceptTos}
        />
      </Island>
    );
  }

  return (
    <>
      <Island className={styles.product}>
        {photoUrl && (
          <img
            ref={ref}
            className={styles.picture}
            src={photoUrl}
            draggable={false}
            width={photo!.dimensions?.width}
            height={photo!.dimensions?.height}
            alt=""
          />
        )}
        {!photoUrl && photo && (
          <Skeleton
            width={photo.dimensions?.width}
            height={photo.dimensions?.height}
            className={styles.picture}
            animation="pulse"
            forceAspectRatio
          />
        )}
        <div className={styles.text}>
          <h5 className={styles.title}>{title}</h5>
          {description && (
            <div className={styles.description}>
              {renderText(description, ['br', 'links', 'emoji'])}
            </div>
          )}
        </div>
      </Island>
      <Island>
        {invoice.prices.map((item) => (
          renderPaymentItem(lang, item.label, item.amount, invoice.currency)
        ))}
        {shippingPrices && shippingPrices.map((item) => (
          renderPaymentItem(lang, item.label, item.amount, invoice.currency)
        ))}
        {suggestedTipAmounts && suggestedTipAmounts.length > 0 && renderTips()}
        {totalPrice !== undefined && (
          renderPaymentItem(lang, lang('CheckoutTotalAmount'), totalPrice, invoice.currency, true)
        )}
      </Island>
      <Island>
        {!isPaymentFormUrl && renderInfoRow({
          title: paymentMethod,
          label: lang('PaymentCheckoutMethod'),
          icon: 'card',
          onClick: isInteractive ? handlePaymentMethodClick : undefined,
        })}
        {paymentProvider && (
          <Row
            before={(
              <RowIcon>
                <i className={buildClassName(styles.provider, styles[paymentProvider.toLowerCase()])} />
              </RowIcon>
            )}
            title={paymentProvider}
            titleClassName={styles.providerTitle}
            subtitle={lang('PaymentCheckoutProvider')}
            dividerInset={RowDividerInset.IconCompact}
            isStatic
          />
        )}
        {(needAddress || (!isInteractive && shippingAddress)) && renderInfoRow({
          title: shippingAddress,
          label: lang('PaymentShippingAddress'),
          icon: 'location',
          onClick: isInteractive ? handleInfoClick : undefined,
        })}
        {(hasShippingOptions || (!isInteractive && shippingMethod)) && renderInfoRow({
          title: shippingMethod,
          label: lang('PaymentCheckoutShippingMethod'),
          icon: 'truck',
          onClick: isInteractive ? handleShippingMethodClick : undefined,
        })}
        {name && renderInfoRow({
          title: name,
          label: lang('PaymentCheckoutName'),
          icon: 'user',
          onClick: isInteractive ? handleInfoClick : undefined,
        })}
        {email && renderInfoRow({
          title: email,
          label: lang('PaymentShippingEmailPlaceholder'),
          icon: 'mention',
          onClick: isInteractive ? handleInfoClick : undefined,
        })}
        {phone && renderInfoRow({
          title: phone,
          label: lang('PaymentCheckoutPhoneNumber'),
          icon: 'phone',
          onClick: isInteractive ? handleInfoClick : undefined,
        })}
      </Island>
      {termsUrl && renderTos(termsUrl)}
    </>
  );
};

export default memo(Checkout);

function renderPaymentItem(
  lang: LangFn, title: string, value: number, currency: string, isTotal?: boolean,
) {
  return (
    <div className={buildClassName(styles.priceItem, isTotal && styles.total)}>
      <div className={styles.priceLabel}>
        {title}
      </div>
      <div>
        {formatCurrency(lang, value, currency)}
      </div>
    </div>
  );
}

function renderInfoRow({
  title,
  label,
  icon,
  onClick,
}: {
  title: string | undefined;
  label: string;
  icon: IconName;
  onClick?: NoneToVoidFunction;
}) {
  return (
    <Row
      before={<RowIcon name={icon} />}
      title={title || label}
      titleClassName={styles.infoTitle}
      subtitle={title ? label : undefined}
      dividerInset={RowDividerInset.IconCompact}
      isStatic={!onClick}
      onClick={onClick}
    />
  );
}
