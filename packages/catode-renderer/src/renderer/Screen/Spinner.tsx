import {
  keyframes,
  styled,
} from 'solid-styled-components';

const circle = (size: string) => `
  border-radius: 50%;
  width: ${size};
  height: ${size};
`;

const spin = keyframes`
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
`;

const Container = styled.div`
  ${circle('4em')}
  position: relative;
  text-indent: -9999em;
  border-top: 0.3em solid rgba(255, 255, 255, 0.2);
  border-right: 0.3em solid rgba(255, 255, 255, 0.2);
  border-bottom: 0.3em solid rgba(255, 255, 255, 0.2);
  border-left: 0.3em solid #ffffff;
  transform: translateZ(0);
  animation: ${spin} 1.1s infinite linear;
`;

export function Spinner() {
  return (
    <Container />
  );
}
