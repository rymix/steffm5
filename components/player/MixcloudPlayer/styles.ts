import styled from "styled-components";

export const StyledMixcloudPlayer = styled.div`
  max-width: 600px;
  margin: 0 auto;
  padding: 20px;
`;

// The Mixcloud widget drives playback but is never shown. It must stay inside
// the viewport: off-screen or clipped cross-origin iframes are throttled by
// Chrome and the widget never initialises its API, so playback never starts.
// Keep it on-screen, invisible and non-interactive instead.
export const StyledMixcloudPlayerWidget = styled.div`
  position: fixed;
  bottom: 0;
  left: 0;
  width: 300px;
  height: 120px;
  opacity: 0;
  pointer-events: none;
`;

export const StyledErrorMessage = styled.div`
  color: red;
`;

export const StyledRetryButton = styled.button`
  margin-left: 10px;
`;

export const StyledPlayerIframe = styled.iframe`
  border: none;
`;
