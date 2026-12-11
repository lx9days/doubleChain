import CanvasController from 'green-controller';
import {LineLayer, ScatterplotLayer} from '@deck.gl/layers';

export function create(host, width, height) {
  const controller = new CanvasController({
    container: host.id, containerWidth: width, containerHeight: height,
    zoom: 0, minZoom: -24, maxZoom: 24
  }, {fire() {}});
  const {deck, gl} = controller;
  if (!gl) {
    deck.finalize();
    throw new Error('WebGL2 unavailable');
  }
  // The SVG overlay owns input and the camera for both renderers.
  deck.setProps({controller: false, parameters: {depthTest: false}});
  return {
    draw(nodes, edges) {
      deck.setProps({layers: [
        new LineLayer({
          id: 'applications', data: edges, widthUnits: 'common',
          getSourcePosition: edge => edge.source,
          getTargetPosition: edge => edge.target,
          getColor: edge => edge.color, getWidth: edge => edge.width
        }),
        new ScatterplotLayer({
          id: 'entities', data: nodes, stroked: true,
          radiusUnits: 'common', lineWidthUnits: 'common',
          getPosition: node => node.position, getRadius: node => node.radius,
          getFillColor: node => node.fill, getLineColor: node => node.border,
          getLineWidth: node => node.stroke
        })
      ]});
    },
    move(camera, width, height) {
      host.style.width = width + 'px';
      host.style.height = height + 'px';
      deck.setProps({width, height, viewState: {
        target: [camera.x + camera.w / 2, camera.y + camera.h / 2, 0],
        zoom: Math.log2(width / camera.w)
      }});
    },
    dispose() { deck.finalize(); }
  };
}
