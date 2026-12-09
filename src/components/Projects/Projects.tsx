'use client';

import { useRef } from 'react';
import ProjectCard from './ProjectCard';
import useInView from '../../hooks/useInView';
import PROJECTS, { FEATURED_PROJECT_IDS } from '../../data/projects';
import styles from './Projects.module.scss';
import reveal from '../../styles/reveal.module.scss';

interface ProjectsProps {
  initialProjects?: any[];
}

export default function Projects({ initialProjects }: ProjectsProps) {
  const allProjects = initialProjects && initialProjects.length > 0 ? initialProjects : PROJECTS;
  const explicitlyShown = allProjects.filter((project: any) => project.showOnHome === true);
  const featuredProjects = FEATURED_PROJECT_IDS.map((id) =>
    allProjects.find((project: any) => project.id === id && project.showOnHome !== false)
  ).filter(Boolean) as any[];

  const displayProjects =
    explicitlyShown.length > 0
      ? explicitlyShown
      : featuredProjects.length > 0
      ? featuredProjects
      : allProjects.filter((p: any) => p.showOnHome !== false).slice(0, 3);

  const gridRef = useRef<HTMLDivElement>(null);
  const visible = useInView(gridRef);
  const sectionRef = useRef<HTMLElement>(null);
  const sectionVisible = useInView(sectionRef, 0.1);

  return (
    <section
      className={`${styles.projects} ${reveal.sectionReveal} ${
        sectionVisible ? reveal.sectionVisible : ''
      }`}
      id="projects"
      ref={sectionRef}
    >
      <div className={styles.inner}>
        <h2 className={styles.heading}>
          <span className={styles.highlight}>Our Work,</span> Out in the Sun
        </h2>

        <div className={styles.grid} ref={gridRef}>
          {displayProjects.map((project, index) => (
            <div
              key={project.id}
              className={`${styles.cardReveal} ${visible ? styles.cardVisible : ''}`}
              style={{ transitionDelay: `${index * 100}ms` }}
            >
              <ProjectCard
                id={project.id}
                image={project.image}
                category={project.category}
                title={project.title}
                location={`${project.city}${project.state ? `, ${project.state}` : ''}`}
                power={`${project.size} Solar`}
                date={project.date}
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
