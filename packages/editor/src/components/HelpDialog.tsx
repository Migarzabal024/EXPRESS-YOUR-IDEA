import { useApi } from '../api-context';
import { useAppStore } from '../state/app-store';
import { Modal } from './Modal';

/** Ayuda básica pensada para cualquier persona, sin términos técnicos. */
export function HelpDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const api = useApi();
  const settings = useAppStore((s) => s.settings);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Ayuda"
      width={560}
      footer={
        <button className="btn btn--primary" onClick={onClose}>
          Entendido
        </button>
      }
    >
      <div className="help">
        <section>
          <h3 className="help__title">Dónde se guarda tu trabajo</h3>
          <p>
            Cada proyecto es una carpeta en tu computadora. Por defecto se crean en{' '}
            <strong className="help__path">{settings?.defaultStoragePath ?? 'Documentos'}</strong>.
            Todo se guarda ahí: textos, imágenes y audios. No hace falta internet ni una cuenta.
          </p>
        </section>
        <section>
          <h3 className="help__title">Trabajar en el lienzo</h3>
          <p>
            Elige una herramienta en la barra de arriba: texto, nota, rectángulo, círculo, flecha,
            dibujo, resaltador, imagen o audio. Haz <strong>doble clic</strong> en una nota o una forma
            para escribir adentro. Para relacionar dos ideas, usa la <strong>flecha</strong> y arrastra
            de una a otra. Los colores se cambian en el panel de la derecha. Para moverte, mantén la
            barra <kbd>Espacio</kbd> y arrastra; <kbd>Ctrl</kbd> + rueda del mouse hace zoom.
            También puedes arrastrar imágenes y audios desde tu computadora. Todo se guarda solo.
          </p>
          <p>
            El botón <strong>Formas</strong> trae figuras para diagramas de flujo (rombo, cilindro,
            prisma y más). La <strong>tipografía</strong> se elige en el panel derecho. Para{' '}
            <strong>girar</strong>, arrastra la manija redonda de arriba del objeto.{' '}
            <kbd>Ctrl</kbd> + <kbd>C</kbd> y <kbd>Ctrl</kbd> + <kbd>V</kbd> copian y pegan lo
            seleccionado.
          </p>
        </section>
        <section>
          <h3 className="help__title">Capas y grupos</h3>
          <p>
            En el panel <strong>Capas</strong> ves todo lo del lienzo: lo de arriba queda adelante.
            Arrastra una capa para ponerla encima o debajo de otra. <kbd>Ctrl</kbd> + <kbd>G</kbd>{' '}
            agrupa lo seleccionado; con <strong>doble clic</strong> entras al grupo para editar una
            parte. El ojo oculta una capa y el candado la bloquea para que no se mueva.
          </p>
        </section>
        <section>
          <h3 className="help__title">Audio y links</h3>
          <p>
            Los <strong>auriculares</strong> abren un reproductor para escuchar audios de tu computadora
            mientras trabajas. El <strong>micrófono</strong> de la barra (tecla <kbd>G</kbd>) graba y deja
            la grabación en el lienzo. Para poner un link en un texto, selecciónalo y presiona{' '}
            <kbd>Ctrl</kbd> + <kbd>K</kbd>; un clic sobre el link lo abre en el navegador.
          </p>
        </section>
        <section>
          <h3 className="help__title">Temas de color</h3>
          <p>
            El botón de la <strong>paleta</strong>, arriba a la derecha, cambia el aspecto de la app:
            Papel, Noche, Pizarrón, Plano, Celeste, Violeta y más. Se recuerda al volver a abrirla y
            no cambia tus proyectos.
          </p>
        </section>
        <section>
          <h3 className="help__title">Copiar o llevar un proyecto a otra computadora</h3>
          <p>
            Copia la carpeta del proyecto completa (por ejemplo, a un pendrive o a OneDrive). En la
            otra computadora, instala Express Your Idea y usa <strong>Abrir proyecto</strong> para
            elegir esa carpeta.
          </p>
        </section>
        <section>
          <h3 className="help__title">Buscar</h3>
          <p>
            <kbd>Ctrl</kbd> + <kbd>F</kbd> busca proyectos en la pantalla principal, y palabras dentro
            del proyecto cuando tienes uno abierto. Escribe una frase “entre comillas” para buscarla
            exacta.
          </p>
        </section>
        <section>
          <h3 className="help__title">Si eliminas algo por error</h3>
          <p>
            Los proyectos eliminados van a la Papelera de reciclaje de Windows. Desde ahí puedes
            restaurarlos y volver a abrirlos con <strong>Abrir proyecto</strong>.
          </p>
        </section>
        <p className="help__version">Express Your Idea, versión {api.appVersion}</p>
      </div>
    </Modal>
  );
}
